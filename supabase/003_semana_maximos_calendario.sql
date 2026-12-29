-- Migración 003: máximos y porcentajes, competiciones y avisos, mover entrenos,
-- foto de perfil y permiso para llevar la biblioteca de ejercicios.
-- Se puede ejecutar más de una vez sin problema. No borra ningún dato.
begin;

-- Función auxiliar: ¿es atleta mío? ---------------------------------------
create or replace function public.es_mi_atleta(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfiles where id = p_id and entrenador_id = auth.uid());
$$;

-- Perfiles: foto, redondeo y permiso de biblioteca -------------------------
alter table public.perfiles add column if not exists foto text;
alter table public.perfiles add column if not exists redondeo numeric not null default 0.5;
alter table public.perfiles add column if not exists gestiona_biblioteca boolean not null default false;
alter table public.perfiles drop constraint if exists perfiles_redondeo_ok;
alter table public.perfiles add constraint perfiles_redondeo_ok check (redondeo in (0.5, 1, 2.5, 5));
alter table public.perfiles drop constraint if exists perfiles_foto_ok;
alter table public.perfiles add constraint perfiles_foto_ok check (foto is null or foto like id::text || '/%');
grant update (nombre, foto, redondeo) on public.perfiles to authenticated;

-- Los atletas de la lista inicial pueden cargar la biblioteca; al resto se lo da su entrenador
update public.perfiles p set gestiona_biblioteca = true
where p.rol = 'atleta'
  and exists (select 1 from public.miembros m where lower(m.email) = lower(p.email) and m.rol = 'pupilo');

create or replace function public.gestiono_biblioteca() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select gestiona_biblioteca from public.perfiles where id = auth.uid()), false);
$$;
create or replace function public.permitir_biblioteca(p_atleta uuid, p_permitir boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.perfiles set gestiona_biblioteca = coalesce(p_permitir, false) where id = p_atleta and entrenador_id = auth.uid();
  if not found then raise exception 'No es tu atleta'; end if;
end $$;

-- Ejercicios: tipo y de qué máximo sale el porcentaje ----------------------
alter table public.ejercicios add column if not exists tipo text;
alter table public.ejercicios add column if not exists base_id uuid references public.ejercicios(id) on delete set null;
alter table public.ejercicios drop constraint if exists ejercicios_tipo_ok;
alter table public.ejercicios add constraint ejercicios_tipo_ok check (tipo in ('halterofilia', 'hipertrofia'));

drop policy if exists "atleta gestiona biblioteca" on public.ejercicios;
create policy "atleta gestiona biblioteca" on public.ejercicios for all to authenticated
  using (entrenador_id = public.mi_entrenador() and public.gestiono_biblioteca())
  with check (entrenador_id = public.mi_entrenador() and public.gestiono_biblioteca());

-- Máximos: cada fila es una marca; la vigente es la más reciente ------------
create table if not exists public.maximos (
  id uuid primary key default gen_random_uuid(),
  atleta_id uuid not null references public.perfiles(id) on delete cascade,
  ejercicio_id uuid not null references public.ejercicios(id) on delete restrict,
  kg numeric not null check (kg > 0 and kg < 1000),
  fecha date not null default current_date,
  creado_por uuid default auth.uid() references public.perfiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists maximos_atleta_idx on public.maximos (atleta_id, ejercicio_id, fecha desc);
create index if not exists maximos_ejercicio_idx on public.maximos (ejercicio_id);
alter table public.maximos enable row level security;
drop policy if exists "maximos atleta y entrenador" on public.maximos;
create policy "maximos atleta y entrenador" on public.maximos for all to authenticated
  using (atleta_id = auth.uid() or public.es_mi_atleta(atleta_id))
  with check (atleta_id = auth.uid() or public.es_mi_atleta(atleta_id));

-- Competiciones y avisos (atleta_id vacío = para todos los atletas) ---------
create table if not exists public.eventos (
  id uuid primary key default gen_random_uuid(),
  entrenador_id uuid not null references public.perfiles(id) on delete cascade,
  atleta_id uuid references public.perfiles(id) on delete cascade,
  tipo text not null default 'competicion' check (tipo in ('competicion', 'aviso')),
  titulo text not null check (length(trim(titulo)) > 0),
  fecha date not null,
  lugar text not null default '',
  notas text not null default '',
  creado_por uuid default auth.uid() references public.perfiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists eventos_entrenador_idx on public.eventos (entrenador_id, fecha);
create index if not exists eventos_atleta_idx on public.eventos (atleta_id);
alter table public.eventos enable row level security;
drop policy if exists "entrenador gestiona eventos" on public.eventos;
create policy "entrenador gestiona eventos" on public.eventos for all to authenticated
  using (entrenador_id = auth.uid())
  with check (entrenador_id = auth.uid() and public.soy_entrenador() and (atleta_id is null or public.es_mi_atleta(atleta_id)));
drop policy if exists "atleta ve eventos" on public.eventos;
create policy "atleta ve eventos" on public.eventos for select to authenticated
  using (atleta_id = auth.uid() or (atleta_id is null and entrenador_id = public.mi_entrenador()));
drop policy if exists "atleta crea sus competiciones" on public.eventos;
create policy "atleta crea sus competiciones" on public.eventos for insert to authenticated
  with check (atleta_id = auth.uid() and creado_por = auth.uid() and tipo = 'competicion' and entrenador_id = public.mi_entrenador());
drop policy if exists "atleta edita sus competiciones" on public.eventos;
create policy "atleta edita sus competiciones" on public.eventos for update to authenticated
  using (atleta_id = auth.uid() and creado_por = auth.uid())
  with check (atleta_id = auth.uid() and creado_por = auth.uid() and tipo = 'competicion' and entrenador_id = public.mi_entrenador());
drop policy if exists "atleta borra sus competiciones" on public.eventos;
create policy "atleta borra sus competiciones" on public.eventos for delete to authenticated
  using (atleta_id = auth.uid() and creado_por = auth.uid());

-- Mover un entreno de día: el atleta solo puede tocar la fecha --------------
-- fecha_original guarda el día que puso el entrenador, para que vea el cambio.
alter table public.entrenamientos add column if not exists fecha_original date;
create index if not exists entrenamientos_atleta_idx on public.entrenamientos (atleta_id, fecha);
create index if not exists entrenamientos_entrenador_idx on public.entrenamientos (entrenador_id, fecha);
create or replace function public.mover_entreno(p_id uuid, p_fecha date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_fecha is null then raise exception 'Falta la fecha'; end if;
  update public.entrenamientos e set
    fecha_original = case when e.entrenador_id = auth.uid() then null
                          when coalesce(e.fecha_original, e.fecha) = p_fecha then null
                          else coalesce(e.fecha_original, e.fecha) end,
    fecha = p_fecha, updated_at = now()
  where e.id = p_id and auth.uid() in (e.atleta_id, e.entrenador_id);
  if not found then raise exception 'No puedes mover este entrenamiento'; end if;
end $$;

-- Fotos de perfil: privadas, carpeta = id de la persona ---------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 2097152, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "fotos leer" on storage.objects;
create policy "fotos leer" on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (public.carpeta_uuid(name) in (auth.uid(), public.mi_entrenador()) or public.es_mi_atleta(public.carpeta_uuid(name))));
drop policy if exists "fotos subir" on storage.objects;
create policy "fotos subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and public.carpeta_uuid(name) = auth.uid());
drop policy if exists "fotos borrar" on storage.objects;
create policy "fotos borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and public.carpeta_uuid(name) = auth.uid());

-- Permisos ------------------------------------------------------------------
revoke all on public.maximos, public.eventos from anon;
grant select, insert, update, delete on public.maximos, public.eventos to authenticated;
revoke execute on function public.es_mi_atleta(uuid), public.gestiono_biblioteca(), public.permitir_biblioteca(uuid, boolean), public.mover_entreno(uuid, date) from public, anon;
grant execute on function public.es_mi_atleta(uuid), public.gestiono_biblioteca(), public.permitir_biblioteca(uuid, boolean), public.mover_entreno(uuid, date) to authenticated;

commit;
notify pgrst, 'reload schema';
select 'Listo: migración 003 aplicada' as resultado;
