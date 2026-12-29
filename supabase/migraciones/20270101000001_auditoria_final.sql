-- =====================================================================
-- LitroGo · Correcciones de la auditoría final
-- Ejecutar DESPUÉS de 20261231000001_revision_independiente.sql y ANTES de
-- desplegar la versión nueva de la función importar-precios y de la web. Se
-- puede repetir. No borra datos de usuarios.
--
-- Cada bloque corrige un fallo reproducido en pruebas/auditoria.test.mjs o,
-- si hacen falta varias conexiones a la vez, en pruebas/postgres/.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Límites que se saltaban con peticiones simultáneas
-- ---------------------------------------------------------------------
-- Repostajes: contaba sin bloquear, así que varias altas a la vez veían todas "4.999"
create or replace function public.limitar_repostajes()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.perfiles where id = new.usuario_id for update;
  if (select count(*) from public.repostajes where usuario_id = new.usuario_id) >= 5000 then
    raise exception 'LIMITE_REPOSTAJES: has llegado al máximo de repostajes guardados' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- Reportes: tres personas a la vez se veían solo a sí mismas y la opinión seguía publicada. Al bloquearla,
-- cada una espera a la anterior y cuenta también su reporte. ("no key": no choca con la clave ajena.)
create or replace function public.revisar_reportes()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.opiniones where id = new.opinion_id for no key update;
  if (select count(*) from public.reportes_opinion where opinion_id = new.opinion_id) >= 3 then
    update public.opiniones set estado = 'pendiente' where id = new.opinion_id and estado = 'publicada';
  end if;
  return new;
end;
$$;

-- Alertas: las "cumplidas" no cuentan para el plan, y como cada uno puede marcar las suyas se podían guardar infinitas
create or replace function public.limitar_alertas_guardadas()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.perfiles where id = new.usuario_id for update;
  if (select count(*) from public.alertas where usuario_id = new.usuario_id) >= 300 then
    raise exception 'LIMITE_PLAN: tienes demasiadas alertas guardadas; borra alguna de las cumplidas' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists alertas_tope on public.alertas;
create trigger alertas_tope before insert on public.alertas for each row execute function public.limitar_alertas_guardadas();

-- ---------------------------------------------------------------------
-- 2. Sincronización sin duplicados ni cambios que llegan tarde
-- ---------------------------------------------------------------------
-- El navegador pone el identificador de la alerta (como ya hacía con vehículos y repostajes): si se pierde la
-- respuesta y la repite, el servidor la reconoce en vez de crear otra.
grant insert (id) on public.alertas to authenticated;

-- Fecha del último cambio de cada vehículo: la web solo lo modifica si nadie lo ha cambiado desde que lo leyó
alter table public.vehiculos add column if not exists actualizado_en timestamptz not null default now();
drop trigger if exists vehiculos_actualizado on public.vehiculos;
create trigger vehiculos_actualizado before update on public.vehiculos for each row execute function public.marcar_actualizado();

-- ---------------------------------------------------------------------
-- 3. Historial: si el Ministerio corrige un precio sin cambiar la fecha, vale el corregido
--    Antes el precio vigente cambiaba, pero el historial se quedaba con el equivocado.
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
  on conflict (gasolinera_id, combustible_id, fecha_actualizacion) do update set precio = excluded.precio;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Importaciones abandonadas (la función se quedó sin tiempo o se cortó):
--    antes se borraban sin dejar rastro; ahora queda apuntado en el registro
-- ---------------------------------------------------------------------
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
  with restos as (
    select c.id, c.creado_en, c.fecha_datos, c.lotes, (select count(*) from public.importaciones_lotes l where l.importacion_id = c.id) as llegaron
      from public.importaciones_en_curso c where c.creado_en < now() - interval '1 hour'
  ), fuera as (
    delete from public.importaciones_en_curso where id in (select id from restos) returning id
  )
  insert into public.importaciones (fecha_datos, error)
  select r.fecha_datos, format('ABANDONADA: %s de %s lotes; empezó el %s y nunca se publicó', r.llegaron, r.lotes, to_char(r.creado_en at time zone 'Europe/Madrid', 'DD/MM/YYYY HH24:MI'))
    from restos r join fuera f using (id);
  insert into public.importaciones_en_curso (fecha_datos, lotes, estaciones, precios)
  values (p_fecha, p_lotes, p_estaciones, p_precios) returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Avisos: dos ejecuciones a la vez mandaban el mismo aviso dos veces
--    Quien coge el turno los envía; si se queda a medias, el turno caduca.
-- ---------------------------------------------------------------------
create table if not exists public.turnos (
  nombre text primary key check (char_length(nombre) <= 40),
  dueno  uuid not null,
  hasta  timestamptz not null
);
alter table public.turnos enable row level security;   -- sin políticas: solo las funciones de abajo
revoke all on public.turnos from public, anon, authenticated, service_role;

-- Devuelve el identificador del turno, o null si lo tiene otra ejecución
create or replace function public.tomar_turno(p_nombre text, p_segundos integer)
returns uuid language sql security definer set search_path = '' as $$
  insert into public.turnos as t (nombre, dueno, hasta)
  values (p_nombre, gen_random_uuid(), now() + make_interval(secs => least(greatest(p_segundos, 1), 3600)))
  on conflict (nombre) do update set dueno = excluded.dueno, hasta = excluded.hasta where t.hasta < now()
  returning dueno;
$$;
create or replace function public.soltar_turno(p_nombre text, p_dueno uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.turnos where nombre = p_nombre and dueno = p_dueno;
$$;

-- ---------------------------------------------------------------------
-- 6. La API corta las consultas a los 8 s; con la lista entera de España algún paso podría pasarse
-- ---------------------------------------------------------------------
alter function public.iniciar_importacion(timestamptz, integer, integer, integer) set statement_timeout = '60s';
alter function public.cargar_lote(uuid, integer, jsonb) set statement_timeout = '60s';
alter function public.alertas_a_notificar() set statement_timeout = '60s';
alter function public.rearmar_alertas() set statement_timeout = '60s';

-- ---------------------------------------------------------------------
-- 7. El hidrógeno se vende por kilos, de 10 a 25 €: con el tope de los litros se perdían casi todos sus precios
-- ---------------------------------------------------------------------
alter table public.precios_actuales drop constraint if exists precios_actuales_precio_check, drop constraint if exists precios_actuales_check,
  add constraint precios_actuales_precio_check check (precio > 0.2 and precio < case when combustible_id = 'hidrogeno' then 50 else 9.999 end);
alter table public.historial_precios drop constraint if exists historial_precios_precio_check, drop constraint if exists historial_precios_check,
  add constraint historial_precios_precio_check check (precio > 0.2 and precio < case when combustible_id = 'hidrogeno' then 50 else 9.999 end);

-- ---------------------------------------------------------------------
-- 8. Permisos, uno a uno
-- ---------------------------------------------------------------------
revoke all on function public.limitar_repostajes(), public.revisar_reportes(), public.limitar_alertas_guardadas(), public.registrar_historial(),
  public.iniciar_importacion(timestamptz, integer, integer, integer), public.tomar_turno(text, integer), public.soltar_turno(text, uuid)
  from public, anon, authenticated;
grant execute on function public.iniciar_importacion(timestamptz, integer, integer, integer), public.tomar_turno(text, integer), public.soltar_turno(text, uuid) to service_role;

commit;
