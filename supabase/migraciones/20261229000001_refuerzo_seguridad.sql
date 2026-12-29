-- =====================================================================
-- LitroGo · Refuerzo de seguridad y de la importación
-- Ejecutar DESPUÉS del esquema inicial (y de semillas.sql). Se puede
-- repetir sin problema. No borra datos de usuarios.
--
-- Cada bloque corrige un fallo reproducido en pruebas/base-datos.test.mjs.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Lo que se cree en el futuro nace cerrado
--    Supabase abre a anon y authenticated todo lo nuevo de "public": una
--    función SECURITY DEFINER añadida más adelante quedaría expuesta.
-- ---------------------------------------------------------------------
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. El usuario solo escribe las columnas que le corresponden
--    Antes podía inventarse creado_en (saltándose el antispam y falseando
--    la fecha pública de una opinión) o los campos que rellena el servidor.
-- ---------------------------------------------------------------------
revoke insert, update on public.vehiculos, public.favoritos, public.repostajes, public.alertas,
                         public.suscripciones_push, public.opiniones, public.reportes_opinion from authenticated;

grant insert (id, usuario_id, marca, modelo, anio, combustible_id, consumo_medio, deposito_litros, principal),
      update (marca, modelo, anio, combustible_id, consumo_medio, deposito_litros, principal)
  on public.vehiculos to authenticated;
grant insert (usuario_id, gasolinera_id) on public.favoritos to authenticated;
grant insert (id, usuario_id, vehiculo_id, gasolinera_id, combustible_id, fecha, litros, precio_litro, importe_total,
              kilometros, deposito_lleno, precio_medio_zona),
      update (vehiculo_id, gasolinera_id, combustible_id, fecha, litros, precio_litro, importe_total,
              kilometros, deposito_lleno, precio_medio_zona)
  on public.repostajes to authenticated;
grant insert (usuario_id, tipo, gasolinera_id, lat, lon, radio_km, nombre_zona, combustible_id, precio_objetivo),
      update (gasolinera_id, lat, lon, radio_km, nombre_zona, combustible_id, precio_objetivo, estado)
  on public.alertas to authenticated;
grant insert (usuario_id, gasolinera_id, valoracion, comentario), update (valoracion, comentario)
  on public.opiniones to authenticated;
grant insert (opinion_id, usuario_id, motivo) on public.reportes_opinion to authenticated;
-- las suscripciones push se registran con registrar_push() (punto 5)

-- ---------------------------------------------------------------------
-- 3. Opiniones: antispam que no se puede reiniciar borrando y moderación
--    que no se puede esquivar
-- ---------------------------------------------------------------------
create table if not exists public.registro_opiniones (
  id          bigint generated always as identity primary key,
  usuario_id  uuid not null references public.perfiles (id) on delete cascade,
  creado_en   timestamptz not null default now()
);
create index if not exists registro_opiniones_idx on public.registro_opiniones (usuario_id, creado_en);
alter table public.registro_opiniones enable row level security;   -- sin políticas: solo el servidor
revoke all on public.registro_opiniones from anon, authenticated;

create or replace function public.limitar_opiniones()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.perfiles where id = new.usuario_id for update;   -- evita carreras entre peticiones simultáneas
  delete from public.registro_opiniones where usuario_id = new.usuario_id and creado_en < now() - interval '2 days';
  if (select count(*) from public.registro_opiniones
       where usuario_id = new.usuario_id and creado_en > now() - interval '24 hours') >= 5 then
    raise exception 'DEMASIADAS_OPINIONES: espera antes de publicar más opiniones' using errcode = 'P0001';
  end if;
  insert into public.registro_opiniones (usuario_id) values (new.usuario_id);
  new.comentario := btrim(new.comentario);
  return new;
end;
$$;

-- Sin enlaces en los comentarios (es el spam más habitual)
alter table public.opiniones drop constraint if exists opiniones_sin_enlaces;
alter table public.opiniones add constraint opiniones_sin_enlaces
  check (comentario !~* '(https?://|www\.)') not valid;

-- Una opinión retirada por moderación no se puede borrar para volver a publicarla.
-- (Al borrar la cuenta sí desaparece, junto con todo lo demás.)
drop policy if exists "borrar mi opinion" on public.opiniones;
create policy "borrar mi opinion" on public.opiniones for delete to authenticated
  using ((select auth.uid()) = usuario_id and estado = 'publicada');

-- Reportes: ni a uno mismo ni en masa
create or replace function public.limitar_reportes()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.opiniones where id = new.opinion_id and usuario_id = new.usuario_id) then
    raise exception 'REPORTE_PROPIO: no puedes reportar tu propia opinión' using errcode = 'P0001';
  end if;
  perform 1 from public.perfiles where id = new.usuario_id for update;
  if (select count(*) from public.reportes_opinion
       where usuario_id = new.usuario_id and creado_en > now() - interval '24 hours') >= 10 then
    raise exception 'DEMASIADOS_REPORTES: espera antes de enviar más reportes' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists reportes_limite on public.reportes_opinion;
create trigger reportes_limite before insert on public.reportes_opinion
  for each row execute function public.limitar_reportes();

-- ---------------------------------------------------------------------
-- 4. Límites de cuenta sin atajos
--    Antes se saltaban con peticiones simultáneas y reactivando alertas.
-- ---------------------------------------------------------------------
create or replace function public.comprobar_limite_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan   public.tipo_cuenta;
  v_max    integer;
  v_actual integer;
begin
  -- al bloquear el perfil, dos altas simultáneas del mismo usuario se comprueban una detrás de otra
  select case when p.tipo_cuenta = 'premium' and (p.premium_hasta is null or p.premium_hasta > now())
              then 'premium'::public.tipo_cuenta else 'gratuita'::public.tipo_cuenta end
    into v_plan
    from public.perfiles p where p.id = new.usuario_id for update;

  if tg_table_name = 'favoritos' then
    select l.max_favoritos into v_max from public.limites_plan l where l.plan = v_plan;
    select count(*) into v_actual from public.favoritos where usuario_id = new.usuario_id;
  elsif tg_table_name = 'alertas' then
    select l.max_alertas into v_max from public.limites_plan l where l.plan = v_plan;
    select count(*) into v_actual from public.alertas
     where usuario_id = new.usuario_id and estado <> 'cumplida' and id <> new.id;
  else
    select l.max_vehiculos into v_max from public.limites_plan l where l.plan = v_plan;
    select count(*) into v_actual from public.vehiculos where usuario_id = new.usuario_id;
  end if;

  if v_max is not null and v_actual >= v_max then
    raise exception 'LIMITE_PLAN: tu cuenta % permite como máximo % en %', v_plan, v_max, tg_table_name
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists alertas_limite_reactivar on public.alertas;
create trigger alertas_limite_reactivar before update of estado on public.alertas
  for each row when (old.estado = 'cumplida' and new.estado <> 'cumplida')
  execute function public.comprobar_limite_plan();

-- Tope de repostajes por usuario (uso normal: unos 100 al año)
create or replace function public.limitar_repostajes()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.repostajes where usuario_id = new.usuario_id) >= 5000 then
    raise exception 'LIMITE_REPOSTAJES: has llegado al máximo de repostajes guardados' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists repostajes_limite on public.repostajes;
create trigger repostajes_limite before insert on public.repostajes
  for each row execute function public.limitar_repostajes();

-- ---------------------------------------------------------------------
-- 5. Notificaciones push
--    El servidor hace una petición a cada "endpoint": solo se admiten los
--    servicios push de los navegadores, para que nadie lo use para llegar
--    a otras direcciones (SSRF).
-- ---------------------------------------------------------------------
create or replace function public.endpoint_push_valido(p_endpoint text)
returns boolean language sql immutable parallel safe set search_path = '' as $$
  select p_endpoint ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/';
$$;
delete from public.suscripciones_push where not public.endpoint_push_valido(endpoint);
alter table public.suscripciones_push drop constraint if exists suscripciones_endpoint_conocido;
alter table public.suscripciones_push add constraint suscripciones_endpoint_conocido
  check (public.endpoint_push_valido(endpoint));

-- Un navegador = una suscripción. Si en el mismo dispositivo entra otra persona,
-- la suscripción pasa a ella (solo quien tiene las claves del navegador puede hacerlo).
create or replace function public.registrar_push(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'NO_AUTENTICADO' using errcode = '42501';
  end if;
  perform 1 from public.perfiles where id = auth.uid() for update;
  delete from public.suscripciones_push
   where endpoint = p_endpoint and (usuario_id = auth.uid() or (p256dh = p_p256dh and auth_clave = p_auth));
  -- como mucho 10 dispositivos: se retiran los más antiguos
  delete from public.suscripciones_push where id in (
    select id from public.suscripciones_push where usuario_id = auth.uid() order by creado_en desc offset 9);
  insert into public.suscripciones_push (usuario_id, endpoint, p256dh, auth_clave)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth);
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Cálculos corregidos
-- ---------------------------------------------------------------------
-- Consumo real: cuenta también los repostajes parciales entre dos depósitos llenos
create or replace function public.consumo_real(p_vehiculo uuid)
returns numeric language sql stable security invoker set search_path = '' as $$
  with llenos as (
    select fecha, kilometros from public.repostajes
     where vehiculo_id = p_vehiculo and kilometros is not null and deposito_lleno
  ), tramo as (
    select min(fecha) as desde, max(fecha) as hasta, max(kilometros) - min(kilometros) as km from llenos
  )
  select case when t.km > 0 then round(
           (select sum(r.litros) from public.repostajes r
             where r.vehiculo_id = p_vehiculo and r.fecha > t.desde and r.fecha <= t.hasta) / t.km * 100, 2) end
    from tramo t;
$$;

-- El mes es el de la hora española, no el de UTC
create or replace view public.gasto_mensual
with (security_invoker = true) as
select r.usuario_id,
       date_trunc('month', r.fecha at time zone 'Europe/Madrid')::date as mes,
       count(*)                                               as repostajes,
       sum(r.litros)                                          as litros,
       sum(r.importe_total)                                   as gasto,
       round(sum(r.importe_total) / nullif(sum(r.litros), 0), 3) as precio_medio,
       sum(case when r.precio_medio_zona is not null
                then round((r.precio_medio_zona * r.litros) - r.importe_total, 2) else 0 end) as ahorro
  from public.repostajes r
 group by r.usuario_id, date_trunc('month', r.fecha at time zone 'Europe/Madrid');

-- Las gasolineras de venta restringida no se ofrecen como si fueran para todos
create or replace function public.gasolineras_cercanas(
  p_lat double precision, p_lon double precision,
  p_radio_km double precision default 10, p_combustible text default 'g95')
returns table (
  id text, rotulo text, direccion text, municipio text, provincia text,
  lat double precision, lon double precision, horario text,
  precio numeric, fecha_ministerio timestamptz, distancia_km double precision)
language sql stable security invoker set search_path = '' as $$
  select g.id, g.rotulo, g.direccion, g.municipio, g.provincia, g.lat, g.lon, g.horario,
         p.precio, p.fecha_ministerio,
         public.distancia_km(p_lat, p_lon, g.lat, g.lon) as distancia_km
    from public.gasolineras g
    join public.precios_actuales p on p.gasolinera_id = g.id and p.combustible_id = p_combustible
   where g.activa
     and g.tipo_venta is distinct from 'R'
     and p_radio_km between 1 and 50
     and g.lat between p_lat - p_radio_km / 111.0 and p_lat + p_radio_km / 111.0
     and g.lon between p_lon - p_radio_km / (111.0 * cos(radians(p_lat))) and p_lon + p_radio_km / (111.0 * cos(radians(p_lat)))
     and public.distancia_km(p_lat, p_lon, g.lat, g.lon) <= p_radio_km
   order by p.precio, distancia_km
   limit 500;
$$;

-- RGPD: la exportación incluye también reportes y dispositivos con avisos
create or replace function public.exportar_mis_datos()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'perfil',      (select to_jsonb(p) from public.perfiles p where p.id = auth.uid()),
    'vehiculos',   coalesce((select jsonb_agg(v) from public.vehiculos v where v.usuario_id = auth.uid()), '[]'),
    'favoritos',   coalesce((select jsonb_agg(f) from public.favoritos f where f.usuario_id = auth.uid()), '[]'),
    'repostajes',  coalesce((select jsonb_agg(r) from public.repostajes r where r.usuario_id = auth.uid()), '[]'),
    'alertas',     coalesce((select jsonb_agg(a) from public.alertas a where a.usuario_id = auth.uid()), '[]'),
    'opiniones',   coalesce((select jsonb_agg(o) from public.opiniones o where o.usuario_id = auth.uid()), '[]'),
    'reportes',    coalesce((select jsonb_agg(r) from public.reportes_opinion r where r.usuario_id = auth.uid()), '[]'),
    'dispositivos_con_avisos', coalesce((select jsonb_agg(jsonb_build_object('servicio', split_part(s.endpoint, '/', 3), 'desde', s.creado_en))
                                 from public.suscripciones_push s where s.usuario_id = auth.uid()), '[]'),
    'exportado_en', now());
$$;

-- ---------------------------------------------------------------------
-- 7. Importación de precios
-- ---------------------------------------------------------------------
insert into public.combustibles (id, nombre, campo_ministerio, orden)
values ('diesel_renovable', 'Diésel renovable', 'Precio Diésel Renovable', 10)
on conflict (id) do nothing;

-- Registro de cada importación: permite saber si el proceso está vivo
create table if not exists public.importaciones (
  id           bigint generated always as identity primary key,
  creado_en    timestamptz not null default now(),
  fecha_datos  timestamptz,
  estaciones   integer,
  cambios      integer,
  retiradas    integer,
  error        text check (char_length(error) <= 500)
);
alter table public.importaciones enable row level security;   -- sin políticas: solo el servidor
revoke all on public.importaciones from anon, authenticated;

create or replace function public.importar_precios(p_datos jsonb, p_fecha timestamptz)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_n integer := 0;
begin
  if p_fecha is null or p_fecha > now() + interval '1 hour' then
    raise exception 'FECHA_NO_VALIDA: %', p_fecha using errcode = '22007';
  end if;
  if exists (select 1 from public.precios_actuales where fecha_ministerio > p_fecha) then
    raise exception 'DATOS_ANTIGUOS: ya hay precios posteriores a %', p_fecha using errcode = 'P0001';
  end if;

  -- distinct on: una estación repetida en la lista no hace fallar el lote entero
  insert into public.gasolineras as g (id, rotulo, direccion, localidad, municipio, id_municipio, provincia,
                                       codigo_postal, lat, lon, horario, tipo_venta, margen, activa, actualizado_en)
  select distinct on (e->>'id')
         e->>'id', coalesce(nullif(e->>'rotulo', ''), 'Sin marca'), coalesce(e->>'direccion', ''), e->>'localidad', e->>'municipio',
         e->>'id_municipio', e->>'provincia', nullif(e->>'cp', ''), (e->>'lat')::float8, (e->>'lon')::float8,
         e->>'horario', nullif(e->>'tipo_venta', ''), nullif(e->>'margen', ''), true, now()
    from jsonb_array_elements(p_datos) e
   order by e->>'id'
  on conflict (id) do update set
    rotulo = excluded.rotulo, direccion = excluded.direccion, localidad = excluded.localidad,
    municipio = excluded.municipio, id_municipio = excluded.id_municipio, provincia = excluded.provincia,
    codigo_postal = excluded.codigo_postal, lat = excluded.lat, lon = excluded.lon, horario = excluded.horario,
    tipo_venta = excluded.tipo_venta, margen = excluded.margen, activa = true, actualizado_en = now();

  insert into public.precios_actuales as pa (gasolinera_id, combustible_id, precio, fecha_ministerio)
  select distinct on (e->>'id', k.key) e->>'id', k.key, (k.value #>> '{}')::numeric, p_fecha
    from jsonb_array_elements(p_datos) e
   cross join lateral jsonb_each(e->'precios') k
    join public.combustibles c on c.id = k.key
   order by e->>'id', k.key
  on conflict (gasolinera_id, combustible_id) do update set
    precio = excluded.precio, fecha_ministerio = excluded.fecha_ministerio
  where pa.precio is distinct from excluded.precio or pa.fecha_ministerio is distinct from excluded.fecha_ministerio;
  get diagnostics v_n = row_count;

  -- combustibles que una estación ha dejado de vender
  delete from public.precios_actuales pa
   where pa.fecha_ministerio < p_fecha
     and pa.gasolinera_id in (select e->>'id' from jsonb_array_elements(p_datos) e);
  return v_n;
end;
$$;

-- Cierre de una importación COMPLETA: retira las estaciones que llevan un día sin aparecer
-- (el historial se conserva). Si la lista ha venido corta, no retira nada.
create or replace function public.cerrar_importacion(p_fecha timestamptz, p_total integer, p_cambios integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_activas integer;
  v_n integer := 0;
begin
  select count(*) into v_activas from public.gasolineras where activa;
  if p_total >= v_activas * 0.9 then
    with retiradas as (
      update public.gasolineras set activa = false
       where activa and actualizado_en < now() - interval '24 hours' returning id
    ), borrados as (
      delete from public.precios_actuales where gasolinera_id in (select id from retiradas)
    )
    select count(*) into v_n from retiradas;
  end if;
  insert into public.importaciones (fecha_datos, estaciones, cambios, retiradas) values (p_fecha, p_total, p_cambios, v_n);
  delete from public.importaciones where creado_en < now() - interval '90 days';
  return v_n;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Alertas inteligentes
--    Solo con precios de las últimas 24 h, y sin repetir el mismo aviso
--    cada día: se vuelve a avisar si baja más o si pasa una semana.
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

-- Cuando el precio vuelve a subir por encima del objetivo, la alerta queda lista para la próxima bajada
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
               or (a.tipo = 'zona' and g.lat between a.lat - a.radio_km / 111.0 and a.lat + a.radio_km / 111.0
                   and public.distancia_km(a.lat, a.lon, g.lat, g.lon) <= a.radio_km)));
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- ---------------------------------------------------------------------
-- 9. Quién puede ejecutar cada función (se cierra todo y se abre lo justo)
-- ---------------------------------------------------------------------
revoke all on function
  public.crear_perfil_nuevo_usuario(), public.marcar_actualizado(), public.comprobar_limite_plan(), public.limitar_opiniones(),
  public.revisar_reportes(), public.registrar_historial(), public.completar_repostaje(), public.limitar_reportes(),
  public.limitar_repostajes(), public.registrar_push(text, text, text), public.endpoint_push_valido(text),
  public.importar_precios(jsonb, timestamptz), public.cerrar_importacion(timestamptz, integer, integer),
  public.alertas_a_notificar(), public.rearmar_alertas(), public.borrar_mi_cuenta(), public.exportar_mis_datos(), public.consumo_real(uuid)
  from public, anon, authenticated;
grant execute on function public.registrar_push(text, text, text), public.borrar_mi_cuenta(),
  public.exportar_mis_datos(), public.consumo_real(uuid) to authenticated;
grant execute on function public.endpoint_push_valido(text) to authenticated, service_role;   -- la usa un CHECK
grant execute on function public.importar_precios(jsonb, timestamptz), public.cerrar_importacion(timestamptz, integer, integer),
  public.alertas_a_notificar(), public.rearmar_alertas() to service_role;
grant select, insert on public.importaciones to service_role;

commit;
