// PostgreSQL real (PGlite) con los roles, el esquema auth y los permisos por
// defecto de Supabase, para probar las migraciones y las políticas RLS.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const leerSQL = (r) => readFileSync(new URL("../../supabase/" + r, import.meta.url), "utf8");
export const MIGRACIONES = {
  inicial: "migraciones/20261110000001_esquema_inicial.sql",
  refuerzo: "migraciones/20261229000001_refuerzo_seguridad.sql",
  atomica: "migraciones/20261230000001_importacion_atomica.sql",
};

export async function crearBase({ refuerzo = true, atomica = true } = {}) {
  const pg = new PGlite();
  await pg.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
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
  return new Base(pg);
}

export class Base {
  constructor(pg) { this.pg = pg; }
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
    const lotes = Math.ceil(lista.length / lote);
    const id = (await this.servidor(`select public.iniciar_importacion(${fecha}, $1, $2) as id`, [lotes, lista.length])).rows[0].id;
    for (let n = 1; n <= lotes; n++) await this.servidor("select public.cargar_lote($1, $2, $3)", [id, n, JSON.stringify(lista.slice((n - 1) * lote, n * lote))]);
    return (await this.servidor("select public.publicar_importacion($1) as r", [id])).rows[0].r;
  }
}

export const estacion = (id, precios = { g95: 1.5, diesel: 1.4 }, extra = {}) => ({
  id: String(id), rotulo: "MARCA " + id, direccion: "Calle " + id, localidad: "Madrid", municipio: "Madrid", id_municipio: "4354",
  provincia: "MADRID", cp: "28001", lat: 40.4 + Number(id) / 10000, lon: -3.7, horario: "L-D: 24H", tipo_venta: "P", margen: "D", precios, ...extra,
});
