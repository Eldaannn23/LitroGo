// Base de pruebas con los roles, el esquema auth y los permisos por defecto de Supabase.
//  - Normalmente PGlite: PostgreSQL compilado a WebAssembly, con UNA sola conexión.
//  - Con PG_PRUEBAS=postgres://... un servidor PostgreSQL de verdad: cada base se crea nueva
//    ("litrogo_prueba_…") y admite varias conexiones. Usa solo un servidor desechable.
// Ninguno de los dos es Supabase: no prueban su API, Auth, los correos ni pg_cron.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const leerSQL = (r) => readFileSync(new URL("../../supabase/" + r, import.meta.url), "utf8");
export const MIGRACIONES = {
  inicial: "migraciones/20261110000001_esquema_inicial.sql",
  refuerzo: "migraciones/20261229000001_refuerzo_seguridad.sql",
  atomica: "migraciones/20261230000001_importacion_atomica.sql",
  revision: "migraciones/20261231000001_revision_independiente.sql",
  auditoria: "migraciones/20270101000001_auditoria_final.sql",
  final: "migraciones/20270102000001_correcciones_finales.sql",
};

export const REAL = process.env.PG_PRUEBAS || "";
/** Un cliente de "pg" con los mismos métodos que PGlite. Solo mantiene vivo el proceso mientras trabaja. */
class Postgres {
  constructor(url) { this.url = url; this.turno = Promise.resolve(); }
  async abrir() {
    this.c = new (await import("pg")).default.Client({ connectionString: this.url });
    this.c.on("error", () => {});            // una conexión cortada a propósito no tira el proceso
    await this.c.connect(); this.pid = this.c.processID; this.c.unref(); return this;
  }
  async vivo(fn) { this.c.ref(); try { return await fn(); } finally { this.c.unref(); } }
  enTurno(fn) { const r = this.turno.then(() => this.vivo(fn)); this.turno = r.catch(() => {}); return r; }
  query(sql, p) { return this.enTurno(() => this.c.query(sql, p)); }
  exec(sql) { return this.enTurno(() => this.c.query(sql)); }
  transaction(fn) {
    return this.enTurno(async () => {
      await this.c.query("begin");
      try { const r = await fn({ query: (s, p) => this.c.query(s, p), exec: (s) => this.c.query(s) }); await this.c.query("commit"); return r; }
      catch (e) { await this.c.query("rollback").catch(() => {}); throw e; }
    });
  }
}
let dicha = false;
async function nuevaBaseReal() {
  const nombre = "litrogo_prueba_" + randomBytes(6).toString("hex"), u = new URL(REAL), jefe = await new Postgres(REAL).abrir();
  dicha ||= console.log("Base de datos: PostgreSQL " + (await jefe.c.query("show server_version")).rows[0].server_version) || true;   // la que se ha usado de verdad
  await jefe.exec("create database " + nombre); await jefe.c.end(); u.pathname = "/" + nombre;
  return new Postgres(u.href).abrir();
}

export async function crearBase({ refuerzo = true, atomica = true, revision = true, auditoria = true, final = true } = {}) {
  const pg = REAL ? await nuevaBaseReal() : new PGlite();
  await pg.exec(`
    do $$ begin create role anon nologin; exception when duplicate_object or unique_violation then null; end $$;
    do $$ begin create role authenticated nologin; exception when duplicate_object or unique_violation then null; end $$;
    do $$ begin create role service_role nologin bypassrls; exception when duplicate_object or unique_violation then null; end $$;
    create schema auth;
    grant usage on schema public, auth to anon, authenticated, service_role;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, raw_user_meta_data jsonb default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    -- lo mismo que hace Supabase: todo lo nuevo de public nace abierto
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;`);
  await pg.exec(leerSQL(MIGRACIONES.inicial));
  await pg.exec(leerSQL("semillas.sql"));
  if (refuerzo) await pg.exec(leerSQL(MIGRACIONES.refuerzo));
  if (refuerzo && atomica) await pg.exec(leerSQL(MIGRACIONES.atomica));
  if (refuerzo && atomica && revision) await pg.exec(leerSQL(MIGRACIONES.revision));
  if (refuerzo && atomica && revision && auditoria) await pg.exec(leerSQL(MIGRACIONES.auditoria));
  if (refuerzo && atomica && revision && auditoria && final) await pg.exec(leerSQL(MIGRACIONES.final));
  return new Base(pg);
}

/** Una base que ya existe, tal como está (para la imagen de Supabase). */
export const abrirBase = async (url) => new Base(await new Postgres(url).abrir());

export class Base {
  constructor(pg) { this.pg = pg; }
  /** Otra conexión a la misma base (solo con un PostgreSQL de verdad). */
  async otra() { return new Base(await new Postgres(this.pg.url).abrir()); }
  async usuario(correo) {
    const r = await this.pg.query("insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id", [correo, { nombre: correo.split("@")[0] }]);
    return r.rows[0].id;
  }
  /** Ejecuta una consulta con el rol y la identidad indicados, como hace la API de Supabase. */
  async como(rol, uid, sql, params = []) {
    return this.pg.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [uid || ""]);
      await tx.exec(`set local role ${rol}`);
      return tx.query(sql, params);
    });
  }
  anon(sql, p) { return this.como("anon", null, sql, p); }
  user(uid, sql, p) { return this.como("authenticated", uid, sql, p); }
  servidor(sql, p) { return this.como("service_role", null, sql, p); }
  admin(sql, p) { return this.pg.query(sql, p); }
  /** Importa como lo hace la Edge Function: zona de espera por lotes y publicación única. "fecha" es SQL. */
  async importar(lista, fecha = "now()", lote = 2000) {
    return (await this.servidor("select public.publicar_importacion($1) as r", [await this.preparar(lista, fecha, lote)])).rows[0].r;
  }
  /** Lo mismo sin publicar: devuelve el identificador de la importación. */
  async preparar(lista, fecha = "now()", lote = 2000) {
    lista = [...new Map(lista.toReversed().map((e) => [e.id, e])).values()].reverse(); // sin repetidas, como la función
    const lotes = Math.ceil(lista.length / lote), precios = lista.reduce((n, e) => n + Object.keys(e.precios).length, 0);
    const id = (await this.servidor(`select public.iniciar_importacion(${fecha}, $1, $2, $3) as id`, [lotes, lista.length, precios])).rows[0].id;
    for (let n = 1; n <= lotes; n++) await this.servidor("select public.cargar_lote($1, $2, $3)", [id, n, JSON.stringify(lista.slice((n - 1) * lote, n * lote))]);
    return id;
  }
}

export const estacion = (id, precios = { g95: 1.5, diesel: 1.4 }, extra = {}) => ({
  id: String(id), rotulo: "MARCA " + id, direccion: "Calle " + id, localidad: "Madrid", municipio: "Madrid", id_municipio: "4354",
  provincia: "MADRID", cp: "28001", lat: 40.4 + Number(id) / 10000, lon: -3.7, horario: "L-D: 24H", tipo_venta: "P", margen: "D", precios, ...extra,
});
