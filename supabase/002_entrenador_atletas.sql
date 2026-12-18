-- Migración 002: varios atletas por entrenador, conexión con código.
-- Los entrenadores son los emails de public.miembros con rol 'entrenador'.
-- Cualquier otra persona que se registre es atleta y se conecta con el código de su entrenador.

-- Perfiles ---------------------------------------------------------------
create table if not exists public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  nombre text not null default '',
  rol text not null default 'atleta' check (rol in ('entrenador','atleta')),
  entrenador_id uuid references public.perfiles(id) on delete set null,
  codigo text unique,
  created_at timestamptz default now()
);
alter table public.perfiles enable row level security;

create or replace function public.nuevo_codigo() returns text language sql volatile as $$
  select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
$$;

create or replace function public.crear_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
declare es_entrenador boolean;
begin
  select exists (select 1 from public.miembros m where lower(m.email) = lower(new.email) and m.rol = 'entrenador') into es_entrenador;
  insert into public.perfiles (id, email, rol, codigo)
  values (new.id, new.email, case when es_entrenador then 'entrenador' else 'atleta' end,
          case when es_entrenador then public.nuevo_codigo() end)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users for each row execute function public.crear_perfil();

-- Perfiles para usuarios que ya existían
insert into public.perfiles (id, email, rol, codigo)
select u.id, u.email,
  case when m.rol = 'entrenador' then 'entrenador' else 'atleta' end,
  case when m.rol = 'entrenador' then public.nuevo_codigo() end
from auth.users u left join public.miembros m on lower(m.email) = lower(u.email)
on conflict (id) do nothing;

-- Funciones auxiliares (security definer para no recursar en RLS)
create or replace function public.mi_entrenador() returns uuid
language sql stable security definer set search_path = public as $$
  select entrenador_id from public.perfiles where id = auth.uid();
$$;
create or replace function public.soy_entrenador() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and rol = 'entrenador');
$$;

drop policy if exists "ver perfiles" on public.perfiles;
create policy "ver perfiles" on public.perfiles for select to authenticated
  using (id = auth.uid() or entrenador_id = auth.uid() or id = public.mi_entrenador());

-- Solo se puede cambiar el propio nombre
drop policy if exists "editar mi nombre" on public.perfiles;
create policy "editar mi nombre" on public.perfiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.perfiles from authenticated, anon;
grant update (nombre) on public.perfiles to authenticated;

-- Conectarse con un código / desconectar
create or replace function public.unirse(p_codigo text) returns text
language plpgsql security definer set search_path = public as $$
declare e record;
begin
  if auth.uid() is null then raise exception 'Sin sesión'; end if;
  select id, nombre into e from public.perfiles where rol = 'entrenador' and codigo = upper(trim(p_codigo));
  if e.id is null then raise exception 'Código no válido'; end if;
  update public.perfiles set entrenador_id = e.id where id = auth.uid() and rol = 'atleta';
  return e.nombre;
end $$;

create or replace function public.quitar_atleta(p_atleta uuid) returns void
language sql security definer set search_path = public as $$
  update public.perfiles set entrenador_id = null where id = p_atleta and entrenador_id = auth.uid();
$$;

create or replace function public.cambiar_codigo() returns text
language plpgsql security definer set search_path = public as $$
declare c text := public.nuevo_codigo();
begin
  update public.perfiles set codigo = c where id = auth.uid() and rol = 'entrenador';
  return c;
end $$;

grant execute on function public.unirse(text), public.quitar_atleta(uuid), public.cambiar_codigo(), public.mi_entrenador(), public.soy_entrenador() to authenticated;

-- Datos por entrenador y atleta -----------------------------------------
alter table public.entrenamientos add column if not exists entrenador_id uuid references public.perfiles(id) on delete cascade;
alter table public.entrenamientos add column if not exists atleta_id uuid references public.perfiles(id) on delete cascade;
alter table public.ejercicios add column if not exists entrenador_id uuid references public.perfiles(id) on delete cascade;

-- Datos de prueba anteriores: se asignan al primer entrenador y al primer atleta conectado (si existen)
update public.entrenamientos set entrenador_id = (select id from public.perfiles where rol = 'entrenador' order by created_at limit 1) where entrenador_id is null;
update public.ejercicios set entrenador_id = (select id from public.perfiles where rol = 'entrenador' order by created_at limit 1) where entrenador_id is null;

drop index if exists public.ejercicios_nombre_uq;
create unique index if not exists ejercicios_entrenador_nombre_uq on public.ejercicios (entrenador_id, lower(nombre));

-- Valores por defecto: quien crea es el entrenador
alter table public.entrenamientos alter column entrenador_id set default auth.uid();
alter table public.ejercicios alter column entrenador_id set default auth.uid();

-- Reglas de acceso nuevas
drop policy if exists "solo miembros" on public.entrenamientos;
drop policy if exists "solo miembros" on public.registros;
drop policy if exists "solo miembros" on public.ejercicios;

drop policy if exists "entrenador gestiona" on public.entrenamientos;
create policy "entrenador gestiona" on public.entrenamientos for all to authenticated
  using (entrenador_id = auth.uid())
  with check (entrenador_id = auth.uid() and public.soy_entrenador()
              and (atleta_id is null or exists (select 1 from public.perfiles p where p.id = atleta_id and p.entrenador_id = auth.uid())));
drop policy if exists "atleta ve los suyos" on public.entrenamientos;
create policy "atleta ve los suyos" on public.entrenamientos for select to authenticated using (atleta_id = auth.uid());

create or replace function public.puedo_ver_entreno(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.entrenamientos e where e.id = p_id and auth.uid() in (e.atleta_id, e.entrenador_id));
$$;
create or replace function public.soy_atleta_de(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.entrenamientos e where e.id = p_id and e.atleta_id = auth.uid());
$$;
grant execute on function public.puedo_ver_entreno(uuid), public.soy_atleta_de(uuid) to authenticated;

drop policy if exists "ver registros" on public.registros;
create policy "ver registros" on public.registros for select to authenticated using (public.puedo_ver_entreno(entrenamiento_id));
drop policy if exists "atleta escribe registro" on public.registros;
create policy "atleta escribe registro" on public.registros for insert to authenticated with check (public.soy_atleta_de(entrenamiento_id));
drop policy if exists "atleta actualiza registro" on public.registros;
create policy "atleta actualiza registro" on public.registros for update to authenticated using (public.soy_atleta_de(entrenamiento_id)) with check (public.soy_atleta_de(entrenamiento_id));

drop policy if exists "entrenador gestiona ejercicios" on public.ejercicios;
create policy "entrenador gestiona ejercicios" on public.ejercicios for all to authenticated
  using (entrenador_id = auth.uid()) with check (entrenador_id = auth.uid() and public.soy_entrenador());
drop policy if exists "atleta ve ejercicios" on public.ejercicios;
create policy "atleta ve ejercicios" on public.ejercicios for select to authenticated using (entrenador_id = public.mi_entrenador());

-- Vídeos: carpeta = id del entrenamiento
drop policy if exists "videos miembros leer" on storage.objects;
drop policy if exists "videos miembros subir" on storage.objects;
drop policy if exists "videos miembros borrar" on storage.objects;
drop policy if exists "videos leer" on storage.objects;
drop policy if exists "videos subir" on storage.objects;
drop policy if exists "videos borrar" on storage.objects;
create or replace function public.carpeta_uuid(p_name text) returns uuid language plpgsql immutable as $$
begin return split_part(p_name, '/', 1)::uuid; exception when others then return null; end $$;
create policy "videos leer" on storage.objects for select to authenticated
  using (bucket_id = 'videos' and public.puedo_ver_entreno(public.carpeta_uuid(name)));
create policy "videos subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'videos' and public.soy_atleta_de(public.carpeta_uuid(name)));
create policy "videos borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'videos' and public.puedo_ver_entreno(public.carpeta_uuid(name)));

-- Conectar ya a los atletas de la lista inicial (miembros con rol 'pupilo') con el primer entrenador,
-- y asignarles los entrenamientos de prueba que no tenían atleta.
update public.perfiles p set entrenador_id = (select id from public.perfiles where rol = 'entrenador' order by created_at limit 1)
where p.rol = 'atleta' and p.entrenador_id is null
  and exists (select 1 from public.miembros m where lower(m.email) = lower(p.email) and m.rol = 'pupilo');
update public.entrenamientos set atleta_id = (
  select p.id from public.perfiles p join public.miembros m on lower(m.email) = lower(p.email)
  where m.rol = 'pupilo' order by p.created_at limit 1)
where atleta_id is null;
