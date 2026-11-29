-- Álbum en vivo (2026-11-29). ARCHIVO ENTREGADO, NO EJECUTADO: lo aplica Muse como paso aparte
-- aprobado. No correr contra producción sin esa aprobación.
--
-- Tabla de fotos que los invitados suben desde el link de la invitación (sin cuenta). Cada fila
-- pertenece a UNA invitación; al borrar la invitación se borran sus fotos (cascade).

create table if not exists public.album_fotos (
  id            uuid primary key default gen_random_uuid(),
  invitacion_id uuid not null references public.invitaciones (id) on delete cascade,
  -- Solo se aceptan URLs de NUESTRO cloud de Cloudinary (dswrrm5u1): un invitado anónimo no puede
  -- guardar un link arbitrario en la base aunque llame a la API directamente.
  url           text not null check (url like 'https://res.cloudinary.com/dswrrm5u1/%'),
  created_at    timestamptz not null default now()
);

create index if not exists album_fotos_invitacion_idx
  on public.album_fotos (invitacion_id, created_at);

-- Máximo 100 fotos por invitación. El sitio también lo muestra, pero el tope real vive aquí.
-- (Dos subidas simultáneas justo en el límite podrían pasarlo por una foto; aceptado en v1.)
create or replace function public.album_fotos_limite()
returns trigger
language plpgsql
as $$
begin
  if (select count(*) from public.album_fotos where invitacion_id = new.invitacion_id) >= 100 then
    raise exception 'limite_album: esta invitación ya tiene 100 fotos en el álbum';
  end if;
  return new;
end;
$$;

drop trigger if exists album_fotos_limite on public.album_fotos;
create trigger album_fotos_limite
  before insert on public.album_fotos
  for each row execute function public.album_fotos_limite();

-- RLS:
--  - anon puede LEER las fotos de cualquier invitación (la página pública es anónima).
--  - anon puede INSERTAR (subida de invitados).
--  - BORRAR y ACTUALIZAR solo para usuarios autenticados. El invitado nunca puede borrar.
--    El panel de admin no tiene login de Supabase: su moderación pasa por /api/admin/album, que
--    usa la service_role key en el servidor (ese camino ignora RLS a propósito).
alter table public.album_fotos enable row level security;

drop policy if exists album_fotos_leer on public.album_fotos;
create policy album_fotos_leer
  on public.album_fotos for select
  to anon, authenticated
  using (true);

drop policy if exists album_fotos_subir on public.album_fotos;
create policy album_fotos_subir
  on public.album_fotos for insert
  to anon, authenticated
  with check (true);

drop policy if exists album_fotos_actualizar on public.album_fotos;
create policy album_fotos_actualizar
  on public.album_fotos for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists album_fotos_borrar on public.album_fotos;
create policy album_fotos_borrar
  on public.album_fotos for delete
  to authenticated
  using (true);
