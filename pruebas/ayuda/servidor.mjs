// Imita la API de Supabase (PostgREST y Auth) sobre la base de pruebas, aplicando
// las MISMAS políticas RLS: cada petición se ejecuta con el rol de quien la hace.
import { createServer } from "node:http";

const CLAVE_SERVIDOR = "clave-servidor-de-prueba";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const q = (n) => { if (!/^[a-z_0-9]+$/.test(n)) throw new Error("nombre no válido: " + n); return `"${n}"`; };

export async function crearServidor(base) {
  const claves = new Map(); // correo → { id, contrasena }
  const peticiones = [], autores = []; // autores[i]: usuario que hizo peticiones[i], para pruebas que van a la vez
  // fallar(ruta) → true responde 503 sin ejecutar nada; demora(metodo, ruta) → ms que tarda en ejecutarse, aunque
  // el navegador ya se haya cansado de esperar (como un servidor de verdad); trasEjecutar(metodo, ruta) → true pierde la respuesta;
  // cortar(ruta) → true corta la conexión SIN ejecutar nada
  const estado = { caido: false, fallar: null, confirmar: false, demora: null, trasEjecutar: null, cortar: null };
  const sesion = (id, email) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const user = { id, email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
    return { access_token: `${b64({ alg: "none" })}.${b64({ sub: id, email, exp, role: "authenticated" })}.x`, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "r-" + id, user };
  };
  const quien = (req) => {
    const t = (req.headers.authorization || "").replace(/^Bearer /, "") || req.headers.apikey || "";
    if (t === CLAVE_SERVIDOR) return { rol: "service_role" };
    try { const c = JSON.parse(Buffer.from(t.split(".")[1], "base64url")); return { rol: "authenticated", uid: c.sub, email: c.email }; } catch { return { rol: "anon" }; }
  };
  const servidor = createServer(async (req, res) => {
    const cab = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*, authorization, apikey, content-type, prefer, x-client-info, accept-profile, content-profile, x-supabase-api-version, x-retry-count", "Access-Control-Allow-Methods": "*", "Content-Type": "application/json" };
    const fin = (st, c) => { res.writeHead(st, cab); res.end(c === undefined ? "" : JSON.stringify(c)); };
    if (req.method === "OPTIONS") return fin(200);
    if (estado.caido) return req.socket.destroy();
    let txt = ""; for await (const t of req) txt += t;
    const cuerpo = txt ? JSON.parse(txt) : null;
    const u = new URL(req.url, "http://x"), yo = quien(req);
    peticiones.push(`${req.method} ${u.pathname}`); autores.push(yo.uid);
    if (estado.fallar?.(u.pathname)) return fin(503, { code: "503", message: "fallo provocado" });
    if (estado.cortar?.(u.pathname)) return req.socket.destroy();
    const espera = estado.demora?.(req.method, u.pathname, cuerpo); if (espera) await new Promise((ok) => setTimeout(ok, espera));
    try {
      if (u.pathname.startsWith("/auth/v1/")) {
        const r = u.pathname.slice(9);
        if (r === "signup") {
          if (claves.has(cuerpo.email)) return fin(422, { code: 422, error_code: "user_already_exists", msg: "User already registered" });
          const { rows } = await base.admin("insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id", [cuerpo.email, cuerpo.data || {}]);
          claves.set(cuerpo.email, { id: rows[0].id, contrasena: cuerpo.password });
          if (estado.confirmar) { claves.get(cuerpo.email).pendiente = true; return fin(200, sesion(rows[0].id, cuerpo.email).user); }
          return fin(200, sesion(rows[0].id, cuerpo.email));
        }
        if (r === "admin/users" && req.method === "GET" && yo.rol === "service_role") {
          const n = Number(u.searchParams.get("per_page")) || 50, { rows } = await base.admin("select id, email from auth.users order by id limit $1 offset $2", [n, n * ((Number(u.searchParams.get("page")) || 1) - 1)]);
          return fin(200, { users: rows.map((x) => ({ ...x, created_at: new Date(claves.has(x.email) ? Date.now() : 0).toISOString() })), aud: "authenticated" });
        }
        if (r === "admin/users" && yo.rol === "service_role") {
          const { rows } = await base.admin("insert into auth.users (email) values ($1) returning id", [cuerpo.email]);
          claves.set(cuerpo.email, { id: rows[0].id, contrasena: cuerpo.password });
          return fin(200, sesion(rows[0].id, cuerpo.email).user);
        }
        if (r.startsWith("admin/users/") && yo.rol === "service_role") {
          const { rows } = await base.admin(`${req.method === "DELETE" ? "delete" : "select id, email"} from auth.users where id = $1${req.method === "DELETE" ? " returning id" : ""}`, [r.slice(12)]);
          return rows.length ? fin(200, rows[0]) : fin(404, { code: 404, error_code: "user_not_found", msg: "User not found" });
        }
        if (r === "user" && req.method === "PUT" && yo.uid) { const c = claves.get(yo.email); if (c.contrasena === cuerpo.password) return fin(422, { code: 422, error_code: "same_password", msg: "New password should be different from the old password." }); c.contrasena = cuerpo.password; return fin(200, sesion(yo.uid, yo.email).user); }
        if (r === "token") {
          const c = claves.get(cuerpo.email);
          if (!c || c.contrasena !== cuerpo.password) return fin(400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
          if (c.pendiente) return fin(400, { code: 400, error_code: "email_not_confirmed", msg: "Email not confirmed" });
          return fin(200, sesion(c.id, cuerpo.email));
        }
        if (r === "user" && yo.uid) return fin(200, sesion(yo.uid, yo.email).user);
        if (r === "logout") return fin(204);
        return fin(200, {});
      }
      const ruta = u.pathname.replace("/rest/v1/", "");
      const ejecutar = (sql, p) => base.como(yo.rol, yo.uid, sql, p);
      if (ruta.startsWith("rpc/")) {
        const args = Object.entries(cuerpo || {}), f = q(ruta.slice(4));
        const p = args.map(([, v]) => (v !== null && typeof v === "object" ? JSON.stringify(v) : v));
        const { rows } = await ejecutar(`select * from public.${f}(${args.map(([k], i) => `${q(k)} => $${i + 1}`).join(", ")})`, p);
        if (estado.trasEjecutar?.(req.method, u.pathname)) return req.socket.destroy();
        const k = rows[0] && Object.keys(rows[0]);
        return fin(200, k?.length === 1 && k[0] === ruta.slice(4) ? rows[0][k[0]] : rows);
      }
      const tabla = "public." + q(ruta), p = [], cond = [];
      const val = (v) => { p.push(v); return "$" + p.length; };
      let orden = "", limite = "";
      for (const [k, v] of u.searchParams) {
        if (["select", "columns", "on_conflict"].includes(k)) continue;
        if (k === "order") { const [c, d] = v.split("."); orden = ` order by ${q(c)} ${d === "desc" ? "desc" : "asc"}`; continue; }
        if (k === "limit") { limite = " limit " + Number(v); continue; }
        const [, op, x] = /^(eq|neq|in|gt|gte|is)\.(.*)$/s.exec(v);
        if (op === "is") { if (x !== "null") throw new Error("is." + x); cond.push(`${q(k)} is null`); }
        else if (op === "in") { const l = x.slice(1, -1).split(",").filter(Boolean).map((s) => s.replace(/^"|"$/g, "")); cond.push(`${q(k)}::text = any(${val(l)}::text[])`); }
        else { const tipo = /_en$|^fecha/.test(k) ? "timestamptz" : op[0] === "g" ? "numeric" : "text"; cond.push(`${q(k)}::${tipo} ${{ eq: "=", neq: "<>", gt: ">", gte: ">=" }[op]} ${val(x)}::text::${tipo}`); }
      }
      const donde = cond.length ? " where " + cond.join(" and ") : "";
      const cols = (u.searchParams.get("select") || "*").split(",").map((c) => (c.trim() === "*" ? "*" : q(c.trim()))).join(", ");
      const uno = /pgrst\.object/.test(req.headers.accept || ""), devolver = /return=representation/.test(req.headers.prefer || "");
      let r;
      const dato = (v) => val(v !== null && typeof v === "object" ? JSON.stringify(v) : v);
      // to_jsonb: las fechas (con microsegundos) y los números salen como los da PostgREST
      const enJSON = (sql) => ejecutar(devolver || req.method === "GET" ? `with x as (${sql}) select to_jsonb(x) as j from x` : sql, p).then((y) => ({ rows: y.rows.map((f) => f.j) }));
      if (req.method === "GET") r = await enJSON(`select ${cols} from ${tabla}${donde}${orden}${limite}`);
      else if (req.method === "POST") {
        const filas = Array.isArray(cuerpo) ? cuerpo : [cuerpo], k = Object.keys(filas[0]);
        r = await enJSON(`insert into ${tabla} (${k.map(q).join(", ")}) values ${filas.map((f) => `(${k.map((c) => dato(f[c])).join(", ")})`).join(", ")}${devolver ? " returning " + cols : ""}`);
      } else if (req.method === "PATCH") {
        const pos = Object.entries(cuerpo).map(([k, v]) => `${q(k)} = ${dato(v)}`);
        r = await enJSON(`update ${tabla} set ${pos.join(", ")}${donde}${devolver ? " returning " + cols : ""}`);
      } else if (req.method === "DELETE") r = await ejecutar(`delete from ${tabla}${donde}`, p);
      if (estado.trasEjecutar?.(req.method, u.pathname)) return req.socket.destroy();
      if (req.method !== "GET" && !devolver) return fin(req.method === "POST" ? 201 : 204);
      if (uno && r.rows.length !== 1) return fin(406, { code: "PGRST116", message: "0 rows" });
      return fin(200, uno ? r.rows[0] : r.rows);
    } catch (e) { return fin(e.code === "42501" ? 403 : 400, { code: e.code, message: e.message }); }
  });
  await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
  return { sesion, claves, url: `http://127.0.0.1:${servidor.address().port}`, claveServidor: CLAVE_SERVIDOR, peticiones, autores, estado, cerrar: () => { servidor.closeAllConnections(); servidor.close(); } };
}
