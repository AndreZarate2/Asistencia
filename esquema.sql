-- Solo se permite el acceso del backend de Supabase.
begin;
create table public.asistencias (
 fecha date primary key,
 registros jsonb not null check (jsonb_typeof(registros)='array'),
 cantidad integer generated always as (jsonb_array_length(registros)) stored,
 revision uuid not null default gen_random_uuid(),
 actualizado timestamptz not null default now()
);
comment on table public.asistencias is 'Una fila por jornada de Lima. Cada elemento contiene una asistencia cifrada con su firma.';
create table public.control_obra (
 clave text primary key check(length(clave) between 1 and 128),
 contenido text not null,
 revision uuid not null default gen_random_uuid(),
 actualizado timestamptz not null default now()
);
alter table public.asistencias enable row level security;
alter table public.control_obra enable row level security;
revoke all on public.asistencias, public.control_obra from public,anon,authenticated;
grant select,insert,update on public.asistencias,public.control_obra to service_role;
insert into public.control_obra(clave,contenido) values('system/health.bin','v1');
notify pgrst,'reload schema';
commit;

begin;
create table public.perfiles_obra (
 clave text primary key check (clave ~ '^[a-f0-9]{64}$'),
 contenido text not null,
 revision uuid not null default gen_random_uuid(),
 actualizado timestamptz not null default now()
);
alter table public.perfiles_obra enable row level security;
revoke all on public.perfiles_obra from public,anon,authenticated;
grant select,insert,update on public.perfiles_obra to service_role;
comment on table public.perfiles_obra is 'Perfiles y firmas cifrados para asistencia. La clave no es el DNI en texto plano.';
notify pgrst,'reload schema';
commit;
