-- 453 · Dispositivos de asistencia: datos de conexión de las terminales Hikvision
--
-- Permite registrar modelo, IP o host, puerto, usuario y contraseña de cada terminal.
-- La contraseña se guarda cifrada (AES-256-GCM, clave derivada en el servidor) y nunca se devuelve.
-- ultima_prueba_* guarda el resultado del botón «Probar conexión».
-- La última sincronización sigue siendo ultimo_evento_at (último evento recibido o importado).
--
-- Idempotente. NO APLICAR en producción desde este PR: solo el archivo.

alter table public.rrhh_asistencia_dispositivos
  add column if not exists host text,
  add column if not exists puerto integer not null default 80,
  add column if not exists usar_https boolean not null default false,
  add column if not exists usuario text,
  add column if not exists clave_cifrada text,
  add column if not exists ultima_prueba_at timestamptz,
  add column if not exists ultima_prueba_ok boolean,
  add column if not exists ultima_prueba_mensaje text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'rrhh_asistencia_dispositivos_puerto_check'
      and conrelid = 'public.rrhh_asistencia_dispositivos'::regclass
  ) then
    alter table public.rrhh_asistencia_dispositivos
      add constraint rrhh_asistencia_dispositivos_puerto_check check (puerto between 1 and 65535);
  end if;
end $$;

comment on column public.rrhh_asistencia_dispositivos.clave_cifrada is
  'Contraseña de la terminal cifrada con AES-256-GCM. Nunca se devuelve al navegador.';

notify pgrst, 'reload schema';
