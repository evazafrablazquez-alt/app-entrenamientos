-- Esquema de la app de entrenamientos. Ejecutar una vez en el SQL Editor de Supabase.

-- Personas autorizadas (solo estos emails pueden ver y escribir datos)
create table if not exists public.miembros (
  email text primary key,
  rol text not null default 'pupilo' check (rol in ('entrenador','pupilo'))
);
alter table public.miembros enable row level security;

create or replace function public.es_miembro() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.miembros where lower(email) = lower(auth.jwt() ->> 'email'));
$$;
grant execute on function public.es_miembro() to authenticated;

drop policy if exists "miembros leen miembros" on public.miembros;
create policy "miembros leen miembros" on public.miembros for select to authenticated using (public.es_miembro());

create table if not exists public.ejercicios (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  grupo text default '',
  descripcion text default '',
  created_at timestamptz default now()
);
create unique index if not exists ejercicios_nombre_uq on public.ejercicios (lower(nombre));

create table if not exists public.entrenamientos (
  id uuid primary key default gen_random_uuid(),
  titulo text not null default 'Entrenamiento',
  fecha date not null default current_date,
  notas text default '',
  items jsonb not null default '[]',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.registros (
  entrenamiento_id uuid primary key references public.entrenamientos(id) on delete cascade,
  hecho boolean not null default false,
  hecho_at timestamptz,
  esfuerzo text default '',
  comentario text default '',
  items jsonb not null default '[]',
  videos jsonb not null default '[]',
  updated_at timestamptz default now()
);

do $$ declare t text; begin
  foreach t in array array['ejercicios','entrenamientos','registros'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "solo miembros" on public.%I', t);
    execute format('create policy "solo miembros" on public.%I for all to authenticated using (public.es_miembro()) with check (public.es_miembro())', t);
  end loop;
end $$;

-- Vídeos: bucket privado, 50 MB por archivo (límite del plan gratuito)
insert into storage.buckets (id, name, public, file_size_limit)
values ('videos', 'videos', false, 52428800)
on conflict (id) do update set file_size_limit = excluded.file_size_limit, public = false;

drop policy if exists "videos miembros leer" on storage.objects;
drop policy if exists "videos miembros subir" on storage.objects;
drop policy if exists "videos miembros borrar" on storage.objects;
create policy "videos miembros leer" on storage.objects for select to authenticated using (bucket_id = 'videos' and public.es_miembro());
create policy "videos miembros subir" on storage.objects for insert to authenticated with check (bucket_id = 'videos' and public.es_miembro());
create policy "videos miembros borrar" on storage.objects for delete to authenticated using (bucket_id = 'videos' and public.es_miembro());

-- Cambia estos dos emails por los vuestros:
-- insert into public.miembros (email, rol) values ('tu@email.com','pupilo'), ('entrenador@email.com','entrenador');
