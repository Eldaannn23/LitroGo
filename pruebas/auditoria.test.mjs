// Fallos encontrados en la auditoría final: fechas y precios (web y servidor), límites, historial, registro y programación.
// Con PG_PRUEBAS la parte de base de datos se ejecuta además contra un PostgreSQL de verdad.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import "../js/calculos.js";
import { crearBase, estacion } from "./ayuda/base.mjs";

const C = globalThis.LitroCalc, leer = (r) => readFileSync(new URL("../" + r, import.meta.url), "utf8");
/** El código de verdad de la función, sin sus tipos: lo que hay entre los combustibles y las claves. */
const S = (() => { const ts = leer("supabase/functions/importar-precios/index.ts"); return new Function(stripTypeScriptTypes(ts.slice(ts.indexOf("const CAMPOS"), ts.indexOf("function claveSecreta")).replace(/const LOTE = .*/, "")) + "; return { num, fechaMinisterio, convertir };")(); })();
const web = (x) => { const w = C.instanteMinisterio(x); return w === null ? null : new Date(w).toISOString(); };

test("fechas: el año también tiene que ser el recibido (0026 no es 1926 ni 2026)", () => {
  for (const a of ["0001", "0026", "0050", "0099", "0100", "0999", "1026", "1899", "1926", "1999", "2100", "2926", "9999"]) for (const f of [web, S.fechaMinisterio]) assert.equal(f(`29/12/${a} 10:00:00`), null, a);
  for (const [t, iso] of [["29/12/2026 10:00:00", "2026-12-29T09:00:00.000Z"], ["1/7/2026 0:00:00", "2026-06-30T22:00:00.000Z"], ["01/01/2000 00:00:00", "1999-12-31T23:00:00.000Z"], ["31/12/2099 23:59:59", "2099-12-31T22:59:59.000Z"]]) for (const f of [web, S.fechaMinisterio]) assert.equal(f(t), iso, t);
});
test("fechas: la web y el servidor dicen siempre lo mismo, también en todos los cambios de hora de 2000 a 2099", () => {
  const raras = [null, undefined, "", " ", "ayer", "29/12/2026", "29/12/2026 10:00", "29/12/2026  10:00:00", " 29/12/2026 10:00:00 ", "29/12/26 10:00:00", "2026-12-29 10:00:00", "29-12-2026 10:00:00", "29/12/2026 10:00:00Z", "29/12/2026 10:0:00", "0/1/2026 1:00:00", "32/1/2026 1:00:00", "31/4/2026 1:00:00", "29/2/2027 1:00:00", "29/2/2028 1:00:00", "1/0/2026 1:00:00", "1/13/2026 1:00:00", "1/1/2026 24:00:00", "1/1/2026 1:60:00", "1/1/2026 1:59:60", 20261229, {}, "٢٩/12/2026 10:00:00"];
  const ultimo = (a, m) => { const d = new Date(Date.UTC(a, m, 0)); return d.getUTCDate() - d.getUTCDay(); }, p = (n) => String(n).padStart(2, "0"); let n = 0;
  for (let a = 2000; a < 2100; a++) for (const m of [3, 10]) for (const h of ["01:59:59", "02:00:00", "02:30:00", "02:59:59", "03:00:00"]) {
    const t = `${p(ultimo(a, m))}/${p(m)}/${a} ${h}`, w = web(t); assert.equal(S.fechaMinisterio(t), w, t); n++;
    if (m === 3) assert.equal(w === null, h.startsWith("02"), t + ": en marzo de 2 a 3 no existe");
    else assert.equal(w, new Date(Date.UTC(a, 9, ultimo(a, 10), +h.slice(0, 2) - (h.startsWith("03") ? 1 : 2), +h.slice(3, 5), +h.slice(6))).toISOString(), t + ": en octubre, la primera de las dos");
  }
  for (const t of raras) assert.equal(S.fechaMinisterio(t), web(t), String(t)); assert.equal(n, 1000);
});
test("precios: decimales exactos y nada de aprovechar un número a medias; igual en la web y en el servidor", () => {
  const ficha = (p, mas = {}) => ({ IDEESS: "1", Latitud: "40,400000", "Longitud (WGS84)": "-3,700000", "Precio Gasolina 95 E5": p, ...mas }), g95 = (f, p) => f(ficha(p)).precios.g95 ?? null;
  for (const [p, v] of [["1,459", 1.459], ["1.459", 1.459], [" 1,459 ", 1.459], [1.459, 1.459], ["1,4594", 1.459], ["1,4596", 1.46], ["1,5abc", null], ["1.450,5", null], ["1,4,5", null], ["1e0", null], ["0x1", null], ["-1,5", null], ["0,200", null], ["0,2004", null], ["0,201", 0.201], ["9,999", null], ["9,9986", null], ["9,998", 9.998], ["", null], [null, null], ["Infinity", null], ["NaN", null], [{}, null], [true, null]])
    assert.deepEqual([g95(C.normalizar, p), g95(S.convertir, p)], [v, v], JSON.stringify(p));
  for (const f of [C.normalizar, S.convertir]) {
    for (const x of [null, undefined, "texto", 5, ficha("1,5", { IDEESS: "1x" }), ficha("1,5", { IDEESS: "" }), ficha("1,5", { Latitud: "40,4x" }), ficha("1,5", { Latitud: "0,0" })]) assert.equal(f(x), null, JSON.stringify(x));
    assert.equal(f(ficha("1,5", { IDEESS: 123 })).id, "123", "un identificador numérico también vale"); assert.equal(f(ficha("1,5", { "Rótulo": 7 })).rotulo, "7");
  }
});
test("una estación repetida: la web se queda con la primera, como el servidor", () => {
  const e = (p) => ({ IDEESS: "1", Latitud: "40,4", "Longitud (WGS84)": "-3,7", "Precio Gasolina 95 E5": p });
  const d = C.leerListado({ Fecha: "29/12/2026 10:00:00", ResultadoConsulta: "OK", ListaEESSPrecio: [e("1,500"), null, e("1,900")] }); assert.deepEqual(d.estaciones.map((x) => x.precios.g95), [1.5]);
});

/* ---------- Base de datos ---------- */
const uno = async (x, q, p) => (await x.admin(q, p)).rows[0];
test("corrección de un precio con la misma fecha: el historial se queda con el bueno", async () => {
  for (const auditoria of [false, true]) {
    const x = await crearBase({ auditoria }), f = "date_trunc('second', now()) - interval '1 hour'"; const t = (await uno(x, `select (${f})::text t`)).t;
    await x.importar([estacion(1, { g95: 1.9 })], `'${t}'`); await x.importar([estacion(1, { g95: 1.5 })], `'${t}'`);
    assert.equal((await uno(x, "select string_agg(precio::text, ' ') h from historial_precios")).h, auditoria ? "1.500" : "1.900", auditoria ? "" : "así fallaba antes");
  }
});
test("el hidrógeno (de 10 a 25 € el kilo) también se importa; un litro a 19,99 € sigue sin valer", async () => {
  const p = S.convertir({ IDEESS: "1", Latitud: "40,4", "Longitud (WGS84)": "-3,7", "Precio Hidrogeno": "19,990", "Precio Gasoleo A": "19,990" }).precios; assert.deepEqual(p, { hidrogeno: 19.99 });
  await assert.rejects((await crearBase({ auditoria: false })).importar([estacion(1, p)]), /check constraint/, "así fallaba antes");
  const x = await crearBase(); await x.importar([estacion(1, p)]); assert.equal((await uno(x, "select precio::text p from precios_actuales")).p, "19.990"); await assert.rejects(x.importar([estacion(1, { diesel: 19.99 })]), /check constraint/);
});
test("una importación abandonada queda apuntada en el registro y se limpia sola", async () => {
  const x = await crearBase(); await x.servidor("select iniciar_importacion(now(), 3, 6, 12)"); await x.admin("update importaciones_en_curso set creado_en = now() - interval '2 hours'");
  await x.importar([estacion(1)]); const r = (await x.admin("select error, estaciones from importaciones order by id")).rows;
  assert.equal(r.length, 2); assert.match(r[0].error, /^ABANDONADA: 0 de 3 lotes/); assert.equal(r[1].error, null); assert.equal((await uno(x, "select count(*)::int n from importaciones_en_curso")).n, 0);
});
test("alertas: marcarlas como cumplidas no permite guardar infinitas", async () => {
  const llenar = async (auditoria) => {
    const x = await crearBase({ auditoria }), u = await x.usuario("a@prueba.test"); await x.importar([estacion(1)]);
    await x.admin("insert into alertas (usuario_id, tipo, gasolinera_id, combustible_id, precio_objetivo, estado) select $1, 'gasolinera', '1', 'g95', 1.4, 'cumplida' from generate_series(1, 1)", [u]);
    await x.admin("alter table alertas disable trigger user"); await x.admin("insert into alertas (usuario_id, tipo, gasolinera_id, combustible_id, precio_objetivo, estado) select $1, 'gasolinera', '1', 'g95', 1.4, 'cumplida' from generate_series(1, 300)", [u]); await x.admin("alter table alertas enable trigger user");
    return x.user(u, "insert into alertas (tipo, gasolinera_id, combustible_id, precio_objetivo) values ('gasolinera', '1', 'g95', 1.3)");
  };
  await llenar(false); await assert.rejects(llenar(true), /LIMITE_PLAN/);
});
test("alertas: el alta lleva su identificador, y repetirla no la duplica ni deja usar la de otro", async () => {
  const x = await crearBase(), [a, b] = [await x.usuario("a@prueba.test"), await x.usuario("b@prueba.test")]; await x.importar([estacion(1)]);
  const alta = "insert into alertas (id, tipo, gasolinera_id, combustible_id, precio_objetivo) values ('00000000-0000-4000-8000-000000000001', 'gasolinera', '1', 'g95', 1.3)";
  await x.user(a, alta); await assert.rejects(x.user(a, alta), { code: "23505" }); await assert.rejects(x.user(b, alta), { code: "23505" });
  assert.deepEqual((await x.admin("select usuario_id from alertas")).rows, [{ usuario_id: a }]);
  await assert.rejects(x.user(a, "insert into alertas (tipo, gasolinera_id, combustible_id, precio_objetivo, ultimo_aviso_en) values ('gasolinera', '1', 'g95', 1.3, now())"), /permission denied/);
});
test("turno de avisos: uno a la vez, caduca solo y no lo suelta quien no lo tiene", async () => {
  const x = await crearBase(), tomar = async (s = 60) => (await x.servidor("select tomar_turno('avisos', $1) t", [s])).rows[0].t, soltar = (t) => x.servidor("select soltar_turno('avisos', $1)", [t]);
  const t = await tomar(); assert.ok(t); assert.equal(await tomar(), null); await soltar("00000000-0000-4000-8000-000000000000"); assert.equal(await tomar(), null, "no era suyo");
  await soltar(t); const u = await tomar(); assert.ok(u); await x.admin("update turnos set hasta = now() - interval '1 second'"); assert.ok(await tomar(), "el de una ejecución muerta caduca");
  const uid = await x.usuario("a@prueba.test"); for (const q of ["select tomar_turno('avisos', 60)", "select soltar_turno('avisos', gen_random_uuid())", "select * from turnos"]) { await assert.rejects(x.anon(q), /permission denied/); await assert.rejects(x.user(uid, q), /permission denied/); }
});
test("vehículos: la fecha del último cambio la pone el servidor", async () => {
  const x = await crearBase(), u = await x.usuario("a@prueba.test"), v = (await x.user(u, "insert into vehiculos (marca, modelo, combustible_id) values ('Seat', 'Ibiza', 'g95') returning id, actualizado_en")).rows[0];
  await x.user(u, "update vehiculos set modelo = 'León'"); const w = await uno(x, "select actualizado_en from vehiculos where id = $1", [v.id]); assert.ok(+new Date(w.actualizado_en) > +new Date(v.actualizado_en));
  await assert.rejects(x.user(u, "update vehiculos set actualizado_en = now()"), /permission denied/);
});
test("la migración de la auditoría se puede repetir sin perder datos", async () => {
  const x = await crearBase(), u = await x.usuario("a@prueba.test"); await x.importar([estacion(1), estacion(2)]); await x.user(u, "insert into favoritos (gasolinera_id) values ('1')"); await x.user(u, "insert into vehiculos (marca, modelo, combustible_id) values ('Seat', 'Ibiza', 'g95')");
  const foto = async () => JSON.stringify([(await x.admin("select * from favoritos")).rows, (await x.admin("select * from vehiculos")).rows, (await x.admin("select * from precios_actuales order by 1, 2")).rows]), antes = await foto();
  for (const m of ["20261229000001_refuerzo_seguridad", "20261230000001_importacion_atomica", "20261231000001_revision_independiente", "20270101000001_auditoria_final", "20270101000001_auditoria_final"]) await x.pg.exec(leer(`supabase/migraciones/${m}.sql`));
  assert.equal(await foto(), antes); await x.importar([estacion(1), estacion(2)]);
});
test("programar la importación: no se ejecuta sin rellenar, y repetirla cambia los datos en vez de duplicarlos", async () => {
  const x = await crearBase(), sql = leer("supabase/programar_importacion.sql").replace(/create extension .*;/g, "");
  await x.pg.exec(`create schema vault; create schema cron; create schema net; create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text, description text);
    create function vault.create_secret(a text, b text, c text) returns uuid language sql as $$ insert into vault.secrets (secret, name, description) values (a, b, c) returning id $$;
    create function vault.update_secret(i uuid, a text, b text, c text) returns void language sql as $$ update vault.secrets set secret = a, name = b, description = c where id = i $$;
    create table cron.job (jobname text primary key, schedule text, command text);
    create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ insert into cron.job values (a, b, c) on conflict (jobname) do update set schedule = b, command = c returning 1::bigint $$;`);
  await assert.rejects(x.pg.exec(sql), /TU-PROYECTO/); await x.pg.exec("rollback").catch(() => {});
  const con = (url, s) => sql.replace(/https:\/\/TU-PROYECTO\.supabase\.co(?=')/, url).replace(/'CAMBIA-ESTE-SECRETO'/, `'${s}'`);
  await assert.rejects(x.pg.exec(con("https://abc.supabase.co", "corto")), /secreto/i); await x.pg.exec("rollback").catch(() => {}); await assert.rejects(x.pg.exec(con("http://abc.supabase.co", "x".repeat(40))), /https/); await x.pg.exec("rollback").catch(() => {});
  assert.equal((await uno(x, "select count(*)::int n from cron.job")).n, 0); await x.pg.exec(con("https://abc.supabase.co", "a".repeat(40))); await x.pg.exec(con("https://xyz.supabase.co/", "b".repeat(40)));
  assert.deepEqual((await x.admin("select name, secret from vault.secrets order by 1")).rows, [{ name: "litrogo_cron", secret: "b".repeat(40) }, { name: "litrogo_url", secret: "https://xyz.supabase.co" }]); assert.equal((await uno(x, "select count(*)::int n from cron.job")).n, 1);
});
