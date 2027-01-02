-- Migración 004: avisos en el móvil cuando se publica un entrenamiento.
-- Se puede ejecutar más de una vez sin problema. No borra ningún dato.
-- El envío lo hace la función de servidor supabase/functions/avisos.
begin;

create extension if not exists pg_net;

-- Móviles que han activado los avisos ---------------------------------------
create table if not exists public.avisos_dispositivos (
  endpoint text primary key check (length(endpoint) < 1000
    and endpoint ~ '^https://([a-z0-9-]+\.)*(googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'),
  persona_id uuid not null references public.perfiles(id) on delete cascade,
  p256dh text not null check (length(p256dh) < 200),
  auth text not null check (length(auth) < 100),
  created_at timestamptz not null default now()
);
create index if not exists avisos_dispositivos_persona_idx on public.avisos_dispositivos (persona_id);

-- Avisos por enviar (sin entrenamiento = aviso de prueba) -------------------
create table if not exists public.avisos_cola (
  id bigint generated always as identity primary key,
  persona_id uuid not null references public.perfiles(id) on delete cascade,
  entrenamiento_id uuid references public.entrenamientos(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists avisos_cola_persona_idx on public.avisos_cola (persona_id);
create index if not exists avisos_cola_entrenamiento_idx on public.avisos_cola (entrenamiento_id);

-- Claves con las que se firman los avisos. Las crea la función de servidor la primera vez.
create table if not exists public.avisos_claves (
  id boolean primary key default true check (id),
  publica text not null,
  privada jsonb not null
);

alter table public.avisos_dispositivos enable row level security;
alter table public.avisos_cola enable row level security;
alter table public.avisos_claves enable row level security;
revoke all on public.avisos_dispositivos, public.avisos_cola, public.avisos_claves from public, anon, authenticated;
grant select on public.avisos_dispositivos to authenticated;
drop policy if exists "ver mis moviles" on public.avisos_dispositivos;
create policy "ver mis moviles" on public.avisos_dispositivos for select to authenticated using (persona_id = (select auth.uid()));

-- Despierta a la función de servidor. Si falla, no molesta a quien publica. --
-- No lleva claves: la llamada solo dice «mira la cola», y lo que se envía sale de la base de datos.
create or replace function public.avisos_despertar() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(url := 'https://rxameegljqsxwxfbpgbp.supabase.co/functions/v1/avisos',
    body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 20000);
exception when others then raise warning 'avisos: %', sqlerrm;
end $$;

-- Al publicar: un solo paso por guardado, aunque sean varios entrenos o atletas
create or replace function public.avisos_al_publicar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.avisos_cola (persona_id, entrenamiento_id)
  select n.atleta_id, n.id from nuevos n
  where n.fecha >= (now() at time zone 'Europe/Madrid')::date -- apuntar entrenos pasados no avisa
    and exists (select 1 from public.avisos_dispositivos d where d.persona_id = n.atleta_id);
  if found then perform public.avisos_despertar(); end if;
  return null;
exception when others then raise warning 'avisos: %', sqlerrm; return null;
end $$;
drop trigger if exists al_publicar_entreno on public.entrenamientos;
create trigger al_publicar_entreno after insert on public.entrenamientos
  referencing new table as nuevos for each statement execute function public.avisos_al_publicar();

-- Lo que usa la app ---------------------------------------------------------
create or replace function public.avisos_activar(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sin sesión'; end if;
  insert into public.avisos_dispositivos (endpoint, persona_id, p256dh, auth) values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update set persona_id = excluded.persona_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  delete from public.avisos_dispositivos where persona_id = auth.uid() and endpoint not in (
    select d.endpoint from public.avisos_dispositivos d where d.persona_id = auth.uid() order by d.created_at desc limit 5);
end $$;
create or replace function public.avisos_desactivar(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.avisos_dispositivos where endpoint = p_endpoint and persona_id = auth.uid();
$$;
create or replace function public.avisos_probar() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.avisos_dispositivos where persona_id = auth.uid()) then raise exception 'Activa antes los avisos'; end if;
  insert into public.avisos_cola (persona_id) values (auth.uid());
  perform public.avisos_despertar();
end $$;

-- Lo que usa la función de servidor -----------------------------------------
create or replace function public.avisos_guardar_claves(p_publica text, p_privada jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.avisos_claves (publica, privada) values (p_publica, p_privada) on conflict (id) do nothing;
$$;
create or replace function public.avisos_leer_claves() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('publica', publica, 'privada', privada) from public.avisos_claves;
$$;
-- Vacía la cola y devuelve, por persona, sus entrenos nuevos y sus móviles
create or replace function public.avisos_recoger() returns jsonb
language sql security definer set search_path = '' as $$
  with cola as (delete from public.avisos_cola returning persona_id, entrenamiento_id, created_at),
  p as (select c.persona_id, bool_or(c.entrenamiento_id is null) as prueba,
      coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'titulo', e.titulo, 'fecha', e.fecha) order by e.fecha) filter (where e.id is not null), '[]') as entrenos
    from cola c left join public.entrenamientos e on e.id = c.entrenamiento_id and e.atleta_id = c.persona_id
    where c.created_at > now() - interval '1 day' group by c.persona_id)
  select coalesce(jsonb_agg(jsonb_build_object('prueba', p.prueba, 'entrenos', p.entrenos, 'moviles',
    (select coalesce(jsonb_agg(jsonb_build_object('endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth)), '[]')
     from public.avisos_dispositivos d where d.persona_id = p.persona_id))), '[]') from p;
$$;
create or replace function public.avisos_baja(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.avisos_dispositivos where endpoint = p_endpoint;
$$;

-- Permisos ------------------------------------------------------------------
revoke execute on function public.avisos_despertar(), public.avisos_al_publicar(), public.avisos_activar(text, text, text), public.avisos_desactivar(text), public.avisos_probar(),
  public.avisos_guardar_claves(text, jsonb), public.avisos_leer_claves(), public.avisos_recoger(), public.avisos_baja(text) from public, anon, authenticated;
grant execute on function public.avisos_activar(text, text, text), public.avisos_desactivar(text), public.avisos_probar() to authenticated;
grant execute on function public.avisos_guardar_claves(text, jsonb), public.avisos_leer_claves(), public.avisos_recoger(), public.avisos_baja(text) to service_role;

commit;
notify pgrst, 'reload schema';
select 'Listo: migración 004 aplicada' as resultado;
