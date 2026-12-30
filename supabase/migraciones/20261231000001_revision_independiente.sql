-- =====================================================================
-- LitroGo · Correcciones de la revisión independiente
-- Ejecutar DESPUÉS de 20261230000001_importacion_atomica.sql y ANTES de
-- desplegar la versión nueva de la función importar-precios. Se puede
-- repetir. No borra datos de usuarios.
--
-- Si vuelves a ejecutar una migración anterior, ejecuta después todas las
-- siguientes: las anteriores vuelven a poner las funciones antiguas.
--
-- Cada bloque corrige un fallo reproducido en pruebas/importacion.test.mjs
-- o en pruebas/base-datos.test.mjs.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Importación: que llegue EXACTAMENTE lo anunciado
--    Antes solo se contaban los lotes: con 1 y 3 de 2 se publicaba igual,
--    un lote repetido con otro contenido sustituía al bueno en silencio,
--    una estación repetida contaba dos veces y una lista sin ningún precio
--    se daba por buena.
-- ---------------------------------------------------------------------
alter table public.importaciones_en_curso add column if not exists precios integer;

-- La antigua no pedía cuántos precios vienen: se quita para que nadie la use
drop function if exists public.iniciar_importacion(timestamptz, integer, integer);

create or replace function public.iniciar_importacion(p_fecha timestamptz, p_lotes integer, p_estaciones integer, p_precios integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  -- el importador ya descarta los datos de más de 24 h; la hora de margen es lo que puede tardar en llegar aquí
  if p_fecha is null or p_fecha > now() + interval '10 minutes' or p_fecha < now() - interval '25 hours' then
    raise exception 'FECHA_NO_VALIDA: %', p_fecha using errcode = '22007';
  end if;
  if p_lotes is null or p_lotes not between 1 and 500 or p_estaciones is null or p_estaciones < p_lotes
     or p_precios is null or p_precios < 1 then
    raise exception 'IMPORTACION_NO_VALIDA: % lotes, % estaciones, % precios', p_lotes, p_estaciones, p_precios using errcode = 'P0001';
  end if;
  if exists (select 1 from public.precios_actuales where fecha_ministerio > p_fecha) then
    raise exception 'DATOS_ANTIGUOS: ya hay precios posteriores a %', p_fecha using errcode = 'P0001';
  end if;
  delete from public.importaciones_en_curso where creado_en < now() - interval '1 hour';   -- restos de una caída
  insert into public.importaciones_en_curso (fecha_datos, lotes, estaciones, precios)
  values (p_fecha, p_lotes, p_estaciones, p_precios) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.cargar_lote(p_importacion uuid, p_lote integer, p_datos jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_lotes  integer;
  v_previo jsonb;
begin
  -- "for share": mientras se carga un lote no se puede publicar ni descartar esta importación
  select lotes into v_lotes from public.importaciones_en_curso where id = p_importacion for share;
  if not found then
    raise exception 'IMPORTACION_DESCONOCIDA: %', p_importacion using errcode = 'P0001';
  end if;
  if p_lote is null or p_lote not between 1 and v_lotes then
    raise exception 'LOTE_FUERA_DE_RANGO: % (del 1 al %)', p_lote, v_lotes using errcode = 'P0001';
  end if;
  if p_datos is null or jsonb_typeof(p_datos) <> 'array' or p_datos = '[]'::jsonb then
    raise exception 'LOTE_NO_VALIDO: el lote % está vacío o no es una lista', p_lote using errcode = 'P0001';
  end if;
  insert into public.importaciones_lotes (importacion_id, lote, datos) values (p_importacion, p_lote, p_datos)
  on conflict (importacion_id, lote) do nothing;
  if not found then
    -- reenviar el MISMO lote (tras un corte de red) no hace nada; con otro contenido es un error
    select datos into v_previo from public.importaciones_lotes where importacion_id = p_importacion and lote = p_lote;
    if v_previo is distinct from p_datos then
      raise exception 'LOTE_REPETIDO: el lote % ya había llegado con otro contenido', p_lote using errcode = 'P0001';
    end if;
  end if;
  return jsonb_array_length(p_datos);
end;
$$;

-- La API de Supabase corta las consultas a los 8 s; este límite propio lo amplía solo aquí.
create or replace function public.publicar_importacion(p_importacion uuid)
returns jsonb language plpgsql security definer set search_path = '' set statement_timeout = '120s' as $$
declare
  v_imp       public.importaciones_en_curso;
  v_previa    public.importaciones;
  v_faltan    text;
  v_sobran    text;
  v_filas     integer;
  v_estac     integer;
  v_precios   integer;
  v_cambios   integer;
  v_escritos  integer;
  v_retiradas integer;
begin
  -- Dos publicaciones a la vez se hacen una detrás de otra. La segunda espera aquí, y lo que lee
  -- después ya incluye lo que publicó la primera: si sus datos son más viejos, no se publican.
  perform pg_advisory_xact_lock(hashtext('litrogo.publicar_importacion'));

  select * into v_imp from public.importaciones_en_curso where id = p_importacion for update;
  if not found then
    raise exception 'IMPORTACION_DESCONOCIDA: %', p_importacion using errcode = 'P0001';
  end if;

  -- Tienen que estar los números 1, 2... N, ni uno más ni uno menos
  select string_agg(n::text, ', ' order by n) into v_faltan from generate_series(1, v_imp.lotes) n
   where not exists (select 1 from public.importaciones_lotes l where l.importacion_id = p_importacion and l.lote = n);
  select string_agg(l.lote::text, ', ' order by l.lote) into v_sobran from public.importaciones_lotes l
   where l.importacion_id = p_importacion and l.lote not between 1 and v_imp.lotes;
  if v_faltan is not null or v_sobran is not null then
    raise exception 'IMPORTACION_INCOMPLETA: de % lotes faltan [%] y sobran [%]', v_imp.lotes, coalesce(v_faltan, ''), coalesce(v_sobran, '')
      using errcode = 'P0001';
  end if;

  -- Y dentro, exactamente las estaciones y los precios anunciados, sin repetidas
  select count(*), count(distinct e->>'id') into v_filas, v_estac
    from public.importaciones_lotes l cross join lateral jsonb_array_elements(l.datos) e
   where l.importacion_id = p_importacion;
  select count(*) into v_precios
    from public.importaciones_lotes l cross join lateral jsonb_array_elements(l.datos) e cross join lateral jsonb_each(e->'precios') k
   where l.importacion_id = p_importacion;
  if v_filas <> v_imp.estaciones or v_estac <> v_imp.estaciones or v_precios is distinct from v_imp.precios then
    raise exception 'IMPORTACION_INCOHERENTE: se anunciaron % estaciones y % precios; han llegado % filas, % estaciones distintas y % precios',
      v_imp.estaciones, v_imp.precios, v_filas, v_estac, v_precios using errcode = 'P0001';
  end if;

  if exists (select 1 from public.precios_actuales where fecha_ministerio > v_imp.fecha_datos) then
    raise exception 'DATOS_ANTIGUOS: ya hay precios posteriores a %', v_imp.fecha_datos using errcode = 'P0001';
  end if;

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
  select e->>'id', coalesce(nullif(e->>'rotulo', ''), 'Sin marca'), coalesce(e->>'direccion', ''), e->>'localidad', e->>'municipio',
         e->>'id_municipio', e->>'provincia', nullif(e->>'cp', ''), (e->>'lat')::float8, (e->>'lon')::float8,
         e->>'horario', nullif(e->>'tipo_venta', ''), nullif(e->>'margen', ''), true, now()
    from public.importaciones_lotes l cross join lateral jsonb_array_elements(l.datos) e
   where l.importacion_id = p_importacion
  on conflict (id) do update set
    rotulo = excluded.rotulo, direccion = excluded.direccion, localidad = excluded.localidad,
    municipio = excluded.municipio, id_municipio = excluded.id_municipio, provincia = excluded.provincia,
    codigo_postal = excluded.codigo_postal, lat = excluded.lat, lon = excluded.lon, horario = excluded.horario,
    tipo_venta = excluded.tipo_venta, margen = excluded.margen, activa = true, actualizado_en = now();

  -- "cambios" son precios nuevos o distintos; a los demás solo se les pone la fecha nueva
  select count(*) into v_cambios
    from public.importaciones_lotes l cross join lateral jsonb_array_elements(l.datos) e cross join lateral jsonb_each(e->'precios') k
    left join public.precios_actuales pa on pa.gasolinera_id = e->>'id' and pa.combustible_id = k.key
   where l.importacion_id = p_importacion and pa.precio is distinct from round((k.value #>> '{}')::numeric, 3);

  -- Un combustible que no esté en el catálogo hace fallar la clave ajena y deshace todo: antes se perdía en silencio
  insert into public.precios_actuales as pa (gasolinera_id, combustible_id, precio, fecha_ministerio)
  select e->>'id', k.key, (k.value #>> '{}')::numeric, v_imp.fecha_datos
    from public.importaciones_lotes l cross join lateral jsonb_array_elements(l.datos) e cross join lateral jsonb_each(e->'precios') k
   where l.importacion_id = p_importacion
  on conflict (gasolinera_id, combustible_id) do update set
    precio = excluded.precio, fecha_ministerio = excluded.fecha_ministerio;

  -- Lo que no viene en esta lista ya no es un precio vigente. Así todos los precios actuales
  -- son siempre de la misma publicación. El historial se conserva.
  delete from public.precios_actuales where fecha_ministerio is distinct from v_imp.fecha_datos;

  -- Con la misma fecha que la anterior puede sobrar alguno de aquella: se quita también
  delete from public.precios_actuales pa where not exists (
    select 1 from (select e->>'id' as id, k.key as comb
                     from public.importaciones_lotes l cross join lateral jsonb_array_elements(l.datos) e cross join lateral jsonb_each(e->'precios') k
                    where l.importacion_id = p_importacion) n
     where n.id = pa.gasolinera_id and n.comb = pa.combustible_id);

  -- Última comprobación: lo publicado es lo anunciado. Si no, se deshace todo.
  select count(*) into v_escritos from public.precios_actuales;
  if v_escritos <> v_imp.precios then
    raise exception 'IMPORTACION_INCOHERENTE: se anunciaron % precios y se publicarían %', v_imp.precios, v_escritos using errcode = 'P0001';
  end if;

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

-- ---------------------------------------------------------------------
-- 2. Quitar un vehículo no borra sus repostajes
--    La web dice "Sus repostajes se conservan", pero la base los borraba, y al
--    sincronizar desaparecían también de los dispositivos. Ahora se quedan
--    sin vehículo asignado.
-- ---------------------------------------------------------------------
alter table public.repostajes drop constraint if exists repostajes_vehiculo_id_usuario_id_fkey;
alter table public.repostajes add constraint repostajes_vehiculo_id_usuario_id_fkey
  foreign key (vehiculo_id, usuario_id) references public.vehiculos (id, usuario_id) on delete set null (vehiculo_id);

-- ---------------------------------------------------------------------
-- 3. Permisos del servidor, dichos uno a uno
--    La función importar-precios dependía de los permisos que Supabase da por
--    defecto a service_role, que no están garantizados en todos los proyectos.
-- ---------------------------------------------------------------------
grant usage on schema public to service_role;
grant select on public.alertas to service_role;
grant update (ultimo_aviso_en, ultimo_precio) on public.alertas to service_role;
grant select, delete on public.suscripciones_push to service_role;
grant select, insert on public.importaciones to service_role;

revoke all on function
  public.iniciar_importacion(timestamptz, integer, integer, integer), public.cargar_lote(uuid, integer, jsonb), public.publicar_importacion(uuid)
  from public, anon, authenticated;
grant execute on function
  public.iniciar_importacion(timestamptz, integer, integer, integer), public.cargar_lote(uuid, integer, jsonb), public.publicar_importacion(uuid)
  to service_role;

commit;
