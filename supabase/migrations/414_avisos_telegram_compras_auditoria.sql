-- 414 · Avisos por Telegram al comprador (error de lectura / rechazo web) y registro de
-- filas borradas con la papelera, para el resumen diario de auditoría del canal.
-- Aditivo. Idempotente. NO aplica cambios en producción por sí sola: hay que correrla
-- en el SQL Editor / pipeline de migraciones cuando el dueño lo apruebe.
-- El código funciona sin estas columnas/tabla (si faltan, solo se omite el registro).

alter table public.ci_facturas_canal_pendientes
  add column if not exists aviso_error_fallo text,
  add column if not exists aviso_rechazo_enviado_at timestamptz,
  add column if not exists aviso_rechazo_fallo text;

comment on column public.ci_facturas_canal_pendientes.aviso_error_fallo is
  'Motivo por el que el aviso de error al comprador no se pudo enviar (p. ej. 403 bot bloqueado). Con valor, no se reintenta. «__reservado__» = envío en curso o cortado.';
comment on column public.ci_facturas_canal_pendientes.aviso_rechazo_enviado_at is
  'Cuándo se avisó al comprador por Telegram que su factura fue rechazada desde la web.';
comment on column public.ci_facturas_canal_pendientes.aviso_rechazo_fallo is
  'Motivo por el que el aviso de rechazo al comprador no se pudo enviar.';

-- Copia mínima de cada fila borrada con la papelera (DELETE duro, sin auditoría hasta ahora).
create table if not exists public.ci_facturas_canal_eliminadas (
  id uuid primary key default gen_random_uuid(),
  pendiente_id uuid not null,
  canal text,
  chat_id text,
  chat_label text,
  estado text,
  proyecto_id uuid,
  invoice_number text,
  supplier_name text,
  mensaje_error text,
  document_storage_path text,
  document_parts jsonb not null default '[]'::jsonb,
  pendiente_created_at timestamptz,
  borrado_completo boolean not null default false,
  borrado_por text,
  borrado_at timestamptz not null default now()
);

comment on table public.ci_facturas_canal_eliminadas is
  'Filas de ci_facturas_canal_pendientes borradas con la papelera de la web. La llena el DELETE de /api/facturas-canal/pendientes/[id]. Las fotos siguen en procurement-documents.';

create index if not exists idx_ci_facturas_canal_eliminadas_borrado_at
  on public.ci_facturas_canal_eliminadas (borrado_at desc);

alter table public.ci_facturas_canal_eliminadas enable row level security;

revoke all on table public.ci_facturas_canal_eliminadas from anon;
revoke all on table public.ci_facturas_canal_eliminadas from public;
grant select on table public.ci_facturas_canal_eliminadas to authenticated;
grant all on table public.ci_facturas_canal_eliminadas to service_role;

drop policy if exists "ci_facturas_canal_eliminadas_select_auth"
  on public.ci_facturas_canal_eliminadas;

create policy "ci_facturas_canal_eliminadas_select_auth"
  on public.ci_facturas_canal_eliminadas
  for select to authenticated
  using (true);

notify pgrst, 'reload schema';
