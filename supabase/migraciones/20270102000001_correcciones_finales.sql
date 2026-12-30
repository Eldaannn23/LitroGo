-- =====================================================================
-- LitroGo · Correcciones finales
-- Ejecutar DESPUÉS de 20270101000001_auditoria_final.sql y ANTES de
-- desplegar la versión nueva de la función importar-precios. Se puede
-- repetir. No borra datos de usuarios.
--
-- Cada bloque se comprueba en pruebas/importacion.test.mjs,
-- pruebas/turnos.test.mjs y pruebas/postgres/.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Importación: se comprueba TODO antes de escribir nada
--    Ya se exigían los lotes, las estaciones y el número de precios anunciados. Pero un combustible
--    desconocido o un precio nulo o imposible solo saltaban por una restricción de las tablas, a mitad de la
--    escritura (se deshacía, pero sin decir qué dato era), y un precio enviado como texto se aceptaba.
-- ---------------------------------------------------------------------
-- El mismo rango que las restricciones de precios_actuales e historial_precios
create or replace function public.precio_valido(p_combustible text, p_precio numeric)
returns boolean language sql immutable parallel safe set search_path = '' as $$
  select coalesce(p_precio > 0.2 and p_precio < case when p_combustible = 'hidrogeno' then 50 else 9.999 end, false);
$$;

-- Una importación sin su número de precios no se puede comprobar: ni a medias ni de una versión anterior
delete from public.importaciones_en_curso where precios is null;
alter table public.importaciones_en_curso alter column precios set not null;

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
  v_mal       text;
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

  -- Fichas: identificador, coordenadas y una lista de precios (aunque esté vacía)
  select format('lote %s, puesto %s (%s)', x.lote, x.puesto, coalesce(left(x.e->>'id', 20), 'sin identificador')) into v_mal
    from (select l.lote, d.puesto, d.e from public.importaciones_lotes l cross join lateral jsonb_array_elements(l.datos) with ordinality d (e, puesto)
           where l.importacion_id = p_importacion) x
   where case when jsonb_typeof(x.e) is distinct from 'object' or jsonb_typeof(x.e->'precios') is distinct from 'object'
                or jsonb_typeof(x.e->'id') is distinct from 'string' or x.e->>'id' !~ '^[0-9]{1,10}$'
                or jsonb_typeof(x.e->'lat') is distinct from 'number' or jsonb_typeof(x.e->'lon') is distinct from 'number' then true
              else (x.e->>'lat')::numeric not between 27 and 44.5 or (x.e->>'lon')::numeric not between -18.5 and 4.6 end
   order by x.lote, x.puesto limit 1;
  if v_mal is not null then
    raise exception 'ESTACION_NO_VALIDA: %', v_mal using errcode = 'P0001';
  end if;

  -- Exactamente las estaciones y los precios anunciados, sin repetidos. (Un combustible repetido dentro de la misma
  -- ficha no puede llegar hasta aquí dos veces: jsonb se queda con uno, y entonces no cuadra el total.)
  select count(*), count(distinct e->>'id') into v_filas, v_estac
    from public.importaciones_lotes l cross join lateral jsonb_array_elements(l.datos) e
   where l.importacion_id = p_importacion;
  select count(distinct (e->>'id', k.key)) into v_precios
    from public.importaciones_lotes l cross join lateral jsonb_array_elements(l.datos) e cross join lateral jsonb_each(e->'precios') k
   where l.importacion_id = p_importacion;
  if v_filas <> v_imp.estaciones or v_estac <> v_imp.estaciones or v_precios is distinct from v_imp.precios then
    raise exception 'IMPORTACION_INCOHERENTE: se anunciaron % estaciones y % precios; han llegado % filas, % estaciones distintas y % precios',
      v_imp.estaciones, v_imp.precios, v_filas, v_estac, v_precios using errcode = 'P0001';
  end if;

  -- Combustibles del catálogo
  select string_agg(distinct left(k.key, 30), ', ') into v_mal
    from public.importaciones_lotes l cross join lateral jsonb_array_elements(l.datos) e cross join lateral jsonb_each(e->'precios') k
   where l.importacion_id = p_importacion and not exists (select 1 from public.combustibles c where c.id = k.key);
  if v_mal is not null then
    raise exception 'COMBUSTIBLE_DESCONOCIDO: %', left(v_mal, 200) using errcode = 'P0001';
  end if;

  -- Precios: un número (ni nulo ni texto) dentro del rango, ya redondeado a los tres decimales que se guardan
  select format('gasolinera %s, %s: %s', e->>'id', k.key, left(k.value::text, 40)) into v_mal
    from public.importaciones_lotes l cross join lateral jsonb_array_elements(l.datos) e cross join lateral jsonb_each(e->'precios') k
   where l.importacion_id = p_importacion
     and case when jsonb_typeof(k.value) <> 'number' then true
              else not public.precio_valido(k.key, round((k.value #>> '{}')::numeric, 3)) end
   limit 1;
  if v_mal is not null then
    raise exception 'PRECIO_NO_VALIDO: %', v_mal using errcode = 'P0001';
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

  -- Hasta aquí no se ha escrito nada. Desde aquí, cualquier error deshace la transacción entera.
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

  -- Última comprobación: lo publicado es, uno a uno, lo recibido, y nada más. Si no, se deshace todo.
  select count(*) into v_escritos
    from public.importaciones_lotes l cross join lateral jsonb_array_elements(l.datos) e cross join lateral jsonb_each(e->'precios') k
    join public.precios_actuales pa on pa.gasolinera_id = e->>'id' and pa.combustible_id = k.key
     and pa.precio = round((k.value #>> '{}')::numeric, 3) and pa.fecha_ministerio = v_imp.fecha_datos
   where l.importacion_id = p_importacion;
  if v_escritos <> v_imp.precios or (select count(*) from public.precios_actuales) <> v_imp.precios then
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
-- 2. Avisos: nunca dos veces, aunque una ejecución se quede colgada
--    El turno duraba 10 minutos y nadie lo volvía a mirar: una ejecución más lenta seguía enviando cuando ya
--    lo tenía otra. Ahora son dos cierres:
--      a) el turno es corto y se renueva en cada lote; quien lo pierde no puede reservar más avisos;
--      b) cada aviso se RESERVA antes de enviarlo. Aunque una ejecución congelada despierte y termine su lote,
--         nadie más habrá enviado esos avisos.
--    Si no se sabe si un aviso ha salido (corte, tiempo agotado), no se repite hasta pasadas 24 horas: es
--    preferible a mandarlo dos veces, y el primero ya no puede llegar tarde (caduca a las 6 horas).
-- ---------------------------------------------------------------------
create table if not exists public.avisos_en_curso (
  alerta_id     uuid primary key references public.alertas (id) on delete cascade,
  turno         uuid not null,
  reservado_en  timestamptz not null default now(),
  previo_en     timestamptz,      -- cómo estaba la alerta, para dejarla igual si el aviso no sale
  previo_precio numeric(5,3)
);
alter table public.avisos_en_curso enable row level security;   -- sin políticas: solo las funciones de abajo
revoke all on public.avisos_en_curso from public, anon, authenticated, service_role;

-- clock_timestamp() y no now(): si la consulta ha estado esperando a otra, cuenta la hora de verdad
create or replace function public.tomar_turno(p_nombre text, p_segundos integer)
returns uuid language sql security definer set search_path = '' as $$
  insert into public.turnos as t (nombre, dueno, hasta)
  values (p_nombre, gen_random_uuid(), clock_timestamp() + make_interval(secs => least(greatest(p_segundos, 1), 3600)))
  on conflict (nombre) do update set dueno = excluded.dueno, hasta = excluded.hasta where t.hasta < clock_timestamp()
  returning dueno;
$$;

-- true si sigue siendo suyo (y lo alarga). Un turno caducado está perdido aunque nadie lo haya cogido todavía.
create or replace function public.renovar_turno(p_nombre text, p_dueno uuid, p_segundos integer)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  -- primero se bloquea y después se mira la hora: si ha habido que esperar, el turno puede haber caducado mientras tanto
  perform 1 from public.turnos where nombre = p_nombre and dueno = p_dueno for update;
  update public.turnos set hasta = clock_timestamp() + make_interval(secs => least(greatest(p_segundos, 1), 3600))
   where nombre = p_nombre and dueno = p_dueno and hasta > clock_timestamp();
  return found;
end;
$$;

-- Reserva un lote. Renueva el turno en la misma transacción: si lo ha perdido, no reserva nada.
-- p_avisos: [{"alerta_id": "...", "precio": 1.459}]. Devuelve las que hay que enviar: si la persona ha
-- borrado, pausado o cambiado la alerta mientras tanto, ya no sale.
create or replace function public.reservar_avisos(p_dueno uuid, p_avisos jsonb, p_segundos integer)
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare v_ids uuid[];
begin
  if not public.renovar_turno('avisos', p_dueno, p_segundos) then
    raise exception 'TURNO_PERDIDO: otra ejecución puede estar enviando los avisos' using errcode = 'P0001';
  end if;
  with pedidas as (
    select (x->>'alerta_id')::uuid as id, (x->>'precio')::numeric as precio from jsonb_array_elements(p_avisos) x
  ), antes as (
    select a.id, a.ultimo_aviso_en, a.ultimo_precio, p.precio
      from public.alertas a join pedidas p on p.id = a.id
     where a.estado = 'activa' and p.precio <= a.precio_objetivo
     order by a.id for update of a
  ), reservadas as (
    -- la misma petición repetida (respuesta perdida) no pisa cómo estaba la alerta al principio
    insert into public.avisos_en_curso as c (alerta_id, turno, previo_en, previo_precio)
    select id, p_dueno, ultimo_aviso_en, ultimo_precio from antes
    on conflict (alerta_id) do update set turno = excluded.turno, reservado_en = now(), previo_en = excluded.previo_en, previo_precio = excluded.previo_precio
      where c.turno <> excluded.turno
  ), marcadas as (
    update public.alertas a set ultimo_aviso_en = now(), ultimo_precio = n.precio from antes n where a.id = n.id returning a.id
  )
  select coalesce(array_agg(id), '{}') into v_ids from marcadas;
  return v_ids;
end;
$$;

-- Con resultado seguro: true, ha salido; false, seguro que no, y la alerta queda como estaba para la próxima.
-- Si no se sabe, no se llama y la reserva se queda. Solo vale para quien la reservó.
create or replace function public.cerrar_aviso(p_dueno uuid, p_alerta uuid, p_enviado boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.avisos_en_curso;
begin
  delete from public.avisos_en_curso where alerta_id = p_alerta and turno = p_dueno returning * into v;
  if found and p_enviado is false then
    update public.alertas set ultimo_aviso_en = v.previo_en, ultimo_precio = v.previo_precio where id = p_alerta;
  end if;
end;
$$;

create or replace function public.alertas_a_notificar()
returns table (alerta_id uuid, usuario_id uuid, gasolinera_id text, rotulo text, combustible_id text,
               precio numeric, precio_objetivo numeric)
language sql stable security definer set search_path = '' set statement_timeout = '60s' as $$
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
      or avisada < now() - interval '7 days'
      -- se reservó y no se supo si llegó a salir
      or (avisada < now() - interval '24 hours' and exists (select 1 from public.avisos_en_curso c where c.alerta_id = mejor.alerta))
   order by avisada nulls first, alerta;   -- la API da 1.000 como mucho: primero, las que nunca se han avisado
$$;

-- ---------------------------------------------------------------------
-- 3. Permisos, uno a uno
-- ---------------------------------------------------------------------
revoke all on function public.precio_valido(text, numeric), public.publicar_importacion(uuid), public.tomar_turno(text, integer),
  public.renovar_turno(text, uuid, integer), public.reservar_avisos(uuid, jsonb, integer), public.cerrar_aviso(uuid, uuid, boolean), public.alertas_a_notificar()
  from public, anon, authenticated;
grant execute on function public.publicar_importacion(uuid), public.tomar_turno(text, integer),
  public.renovar_turno(text, uuid, integer), public.reservar_avisos(uuid, jsonb, integer), public.cerrar_aviso(uuid, uuid, boolean), public.alertas_a_notificar()
  to service_role;

commit;
