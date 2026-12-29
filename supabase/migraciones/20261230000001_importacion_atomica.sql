-- =====================================================================
-- LitroGo · Importación de precios de todo o nada
-- Ejecutar DESPUÉS de 20261229000001_refuerzo_seguridad.sql y ANTES de
-- desplegar la versión nueva de la función importar-precios. Se puede
-- repetir. No borra datos de usuarios.
--
-- Problema que resuelve: antes cada lote se publicaba al llegar. Si el
-- segundo fallaba, 2.000 gasolineras quedaban con el precio nuevo y las
-- demás con el viejo. Ahora los lotes se dejan en una zona de espera y
-- publicar_importacion() los pasa a la vez, en una sola transacción: o se
-- ve la lista nueva entera o se sigue viendo la anterior entera.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Zona de espera (solo la tocan las funciones de este archivo)
-- ---------------------------------------------------------------------
create table if not exists public.importaciones_en_curso (
  id           uuid primary key default gen_random_uuid(),
  creado_en    timestamptz not null default now(),
  fecha_datos  timestamptz not null,
  lotes        integer not null check (lotes between 1 and 500),
  estaciones   integer not null check (estaciones > 0)
);
create table if not exists public.importaciones_lotes (
  importacion_id uuid not null references public.importaciones_en_curso (id) on delete cascade,
  lote           integer not null check (lote >= 1),
  datos          jsonb not null check (jsonb_typeof(datos) = 'array'),
  primary key (importacion_id, lote)
);
alter table public.importaciones_en_curso enable row level security;   -- sin políticas
alter table public.importaciones_lotes    enable row level security;
revoke all on public.importaciones_en_curso, public.importaciones_lotes from public, anon, authenticated, service_role;

alter table public.importaciones add column if not exists precios integer;

-- ---------------------------------------------------------------------
-- 2. Abrir, cargar, publicar, descartar
-- ---------------------------------------------------------------------
create or replace function public.iniciar_importacion(p_fecha timestamptz, p_lotes integer, p_estaciones integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_fecha is null or p_fecha > now() + interval '10 minutes' then
    raise exception 'FECHA_NO_VALIDA: %', p_fecha using errcode = '22007';
  end if;
  if exists (select 1 from public.precios_actuales where fecha_ministerio > p_fecha) then
    raise exception 'DATOS_ANTIGUOS: ya hay precios posteriores a %', p_fecha using errcode = 'P0001';
  end if;
  delete from public.importaciones_en_curso where creado_en < now() - interval '1 hour';   -- restos de una caída
  insert into public.importaciones_en_curso (fecha_datos, lotes, estaciones)
  values (p_fecha, p_lotes, p_estaciones) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.cargar_lote(p_importacion uuid, p_lote integer, p_datos jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  -- reenviar un lote (por ejemplo, tras un corte de red) lo sustituye, no lo duplica
  insert into public.importaciones_lotes (importacion_id, lote, datos) values (p_importacion, p_lote, p_datos)
  on conflict (importacion_id, lote) do update set datos = excluded.datos;
  return jsonb_array_length(p_datos);
end;
$$;

create or replace function public.descartar_importacion(p_importacion uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.importaciones_en_curso where id = p_importacion;
$$;

-- La API de Supabase corta las consultas a los 8 s; este límite propio lo amplía solo aquí.
create or replace function public.publicar_importacion(p_importacion uuid)
returns jsonb language plpgsql security definer set search_path = '' set statement_timeout = '120s' as $$
declare
  v_imp       public.importaciones_en_curso;
  v_previa    public.importaciones;
  v_lotes     integer;
  v_filas     integer;
  v_estac     integer;
  v_precios   integer;
  v_cambios   integer;
  v_retiradas integer;
begin
  -- dos publicaciones a la vez se hacen una detrás de otra
  perform pg_advisory_xact_lock(hashtext('litrogo.publicar_importacion'));

  select * into v_imp from public.importaciones_en_curso where id = p_importacion for update;
  if not found then
    raise exception 'IMPORTACION_DESCONOCIDA: %', p_importacion using errcode = 'P0001';
  end if;

  select count(*), coalesce(sum(jsonb_array_length(datos)), 0) into v_lotes, v_filas
    from public.importaciones_lotes where importacion_id = p_importacion;
  if v_lotes <> v_imp.lotes or v_filas <> v_imp.estaciones then
    raise exception 'IMPORTACION_INCOMPLETA: % de % lotes, % de % estaciones', v_lotes, v_imp.lotes, v_filas, v_imp.estaciones
      using errcode = 'P0001';
  end if;
  if exists (select 1 from public.precios_actuales where fecha_ministerio > v_imp.fecha_datos) then
    raise exception 'DATOS_ANTIGUOS: ya hay precios posteriores a %', v_imp.fecha_datos using errcode = 'P0001';
  end if;

  select count(distinct e->>'id'), count(distinct (e->>'id', k.key)) into v_estac, v_precios
    from public.importaciones_lotes l
   cross join lateral jsonb_array_elements(l.datos) e
    left join lateral jsonb_each(e->'precios') k on true
   where l.importacion_id = p_importacion;

  -- Una lista mucho más corta que la anterior (o casi sin precios) es un fallo del origen.
  -- Pasados dos días sin importar se acepta, por si el cambio fuera real.
  select * into v_previa from public.importaciones
   where error is null and creado_en > now() - interval '48 hours' order by id desc limit 1;
  if v_estac < v_previa.estaciones * 0.9 or v_precios < v_previa.precios * 0.8 then
    raise exception 'LISTA_CORTA: % estaciones y % precios; antes había % y %', v_estac, v_precios, v_previa.estaciones, v_previa.precios
      using errcode = 'P0001';
  end if;

  insert into public.gasolineras as g (id, rotulo, direccion, localidad, municipio, id_municipio, provincia,
                                       codigo_postal, lat, lon, horario, tipo_venta, margen, activa, actualizado_en)
  select distinct on (e->>'id')
         e->>'id', coalesce(nullif(e->>'rotulo', ''), 'Sin marca'), coalesce(e->>'direccion', ''), e->>'localidad', e->>'municipio',
         e->>'id_municipio', e->>'provincia', nullif(e->>'cp', ''), (e->>'lat')::float8, (e->>'lon')::float8,
         e->>'horario', nullif(e->>'tipo_venta', ''), nullif(e->>'margen', ''), true, now()
    from public.importaciones_lotes l cross join lateral jsonb_array_elements(l.datos) e
   where l.importacion_id = p_importacion
   order by e->>'id', l.lote
  on conflict (id) do update set
    rotulo = excluded.rotulo, direccion = excluded.direccion, localidad = excluded.localidad,
    municipio = excluded.municipio, id_municipio = excluded.id_municipio, provincia = excluded.provincia,
    codigo_postal = excluded.codigo_postal, lat = excluded.lat, lon = excluded.lon, horario = excluded.horario,
    tipo_venta = excluded.tipo_venta, margen = excluded.margen, activa = true, actualizado_en = now();

  -- "cambios" son precios nuevos o distintos; a los demás solo se les pone la fecha nueva
  select count(*) into v_cambios
    from (select distinct on (e->>'id', k.key) e->>'id' as id, k.key as comb, round((k.value #>> '{}')::numeric, 3) as precio
            from public.importaciones_lotes l cross join lateral jsonb_array_elements(l.datos) e
           cross join lateral jsonb_each(e->'precios') k
            join public.combustibles c on c.id = k.key
           where l.importacion_id = p_importacion
           order by e->>'id', k.key, l.lote) n
    left join public.precios_actuales pa on pa.gasolinera_id = n.id and pa.combustible_id = n.comb
   where pa.precio is distinct from n.precio;

  insert into public.precios_actuales as pa (gasolinera_id, combustible_id, precio, fecha_ministerio)
  select distinct on (e->>'id', k.key) e->>'id', k.key, (k.value #>> '{}')::numeric, v_imp.fecha_datos
    from public.importaciones_lotes l cross join lateral jsonb_array_elements(l.datos) e
   cross join lateral jsonb_each(e->'precios') k
    join public.combustibles c on c.id = k.key
   where l.importacion_id = p_importacion
   order by e->>'id', k.key, l.lote
  on conflict (gasolinera_id, combustible_id) do update set
    precio = excluded.precio, fecha_ministerio = excluded.fecha_ministerio;

  -- Lo que no viene en esta lista ya no es un precio vigente. Así todos los precios actuales
  -- son siempre de la misma publicación. El historial se conserva.
  delete from public.precios_actuales where fecha_ministerio is distinct from v_imp.fecha_datos;

  -- La gasolinera en sí se retira cuando lleva un día sin aparecer
  update public.gasolineras set activa = false where activa and actualizado_en < now() - interval '24 hours';
  get diagnostics v_retiradas = row_count;

  insert into public.importaciones (fecha_datos, estaciones, precios, cambios, retiradas)
  values (v_imp.fecha_datos, v_estac, v_precios, v_cambios, v_retiradas);
  delete from public.importaciones where creado_en < now() - interval '90 days';
  delete from public.importaciones_en_curso where id = p_importacion;
  return jsonb_build_object('estaciones', v_estac, 'precios', v_precios, 'cambios', v_cambios, 'retiradas', v_retiradas);
end;
$$;

-- Las funciones antiguas publicaban lote a lote: se quitan para que nadie pueda volver a hacerlo
drop function if exists public.importar_precios(jsonb, timestamptz);
drop function if exists public.cerrar_importacion(timestamptz, integer, integer);

-- ---------------------------------------------------------------------
-- 3. Historial: si una gasolinera falta un rato y vuelve con el mismo
--    precio, no se apunta como si hubiera cambiado
-- ---------------------------------------------------------------------
create or replace function public.registrar_historial()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.precio is not distinct from old.precio then return new; end if;
  if tg_op = 'INSERT' and new.precio = (
       select h.precio from public.historial_precios h
        where h.gasolinera_id = new.gasolinera_id and h.combustible_id = new.combustible_id
        order by h.fecha_actualizacion desc limit 1) then return new; end if;
  insert into public.historial_precios (gasolinera_id, combustible_id, precio, fecha_actualizacion)
  values (new.gasolinera_id, new.combustible_id, new.precio, new.fecha_ministerio)
  on conflict do nothing;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Alertas: solo las de quien tiene algún dispositivo con avisos
--    La API devuelve 1.000 filas como mucho. Las alertas sin dispositivo
--    nunca se marcan como avisadas, así que podían ocupar siempre esas
--    1.000 y dejar sin aviso a los demás.
-- ---------------------------------------------------------------------
create or replace function public.alertas_a_notificar()
returns table (alerta_id uuid, usuario_id uuid, gasolinera_id text, rotulo text, combustible_id text,
               precio numeric, precio_objetivo numeric)
language sql stable security definer set search_path = '' as $$
  with mejor as (
    select distinct on (a.id)
           a.id as alerta, a.usuario_id as usuario, g.id as gasolinera, g.rotulo as nombre, a.combustible_id as comb,
           p.precio as actual, a.precio_objetivo as objetivo, a.ultimo_aviso_en as avisada, a.ultimo_precio as anterior
      from public.alertas a
      join public.precios_actuales p on p.combustible_id = a.combustible_id and p.precio <= a.precio_objetivo
                                    and p.fecha_ministerio > now() - interval '24 hours'
      join public.gasolineras g on g.id = p.gasolinera_id and g.activa
     where a.estado = 'activa'
       and exists (select 1 from public.suscripciones_push s where s.usuario_id = a.usuario_id)
       and (   (a.tipo = 'gasolinera' and g.id = a.gasolinera_id)
            or (a.tipo = 'zona' and g.tipo_venta is distinct from 'R'
                and g.lat between a.lat - a.radio_km / 111.0 and a.lat + a.radio_km / 111.0
                and public.distancia_km(a.lat, a.lon, g.lat, g.lon) <= a.radio_km))
     order by a.id, p.precio, g.id
  )
  select alerta, usuario, gasolinera, nombre, comb, actual, objetivo from mejor
   where avisada is null or anterior is null
      or (actual < anterior and avisada < now() - interval '3 hours')
      or avisada < now() - interval '7 days';
$$;

create or replace function public.rearmar_alertas()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  update public.alertas a set ultimo_precio = null
   where a.estado = 'activa' and a.ultimo_precio is not null
     and not exists (
       select 1 from public.precios_actuales p join public.gasolineras g on g.id = p.gasolinera_id and g.activa
        where p.combustible_id = a.combustible_id and p.precio <= a.precio_objetivo
          and (   (a.tipo = 'gasolinera' and g.id = a.gasolinera_id)
               or (a.tipo = 'zona' and g.tipo_venta is distinct from 'R'
                   and g.lat between a.lat - a.radio_km / 111.0 and a.lat + a.radio_km / 111.0
                   and public.distancia_km(a.lat, a.lon, g.lat, g.lon) <= a.radio_km)));
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Permisos: todo cerrado menos para el servidor
-- ---------------------------------------------------------------------
revoke all on function
  public.iniciar_importacion(timestamptz, integer, integer), public.cargar_lote(uuid, integer, jsonb),
  public.publicar_importacion(uuid), public.descartar_importacion(uuid),
  public.alertas_a_notificar(), public.rearmar_alertas(), public.registrar_historial()
  from public, anon, authenticated;
grant execute on function
  public.iniciar_importacion(timestamptz, integer, integer), public.cargar_lote(uuid, integer, jsonb),
  public.publicar_importacion(uuid), public.descartar_importacion(uuid),
  public.alertas_a_notificar(), public.rearmar_alertas()
  to service_role;

commit;
