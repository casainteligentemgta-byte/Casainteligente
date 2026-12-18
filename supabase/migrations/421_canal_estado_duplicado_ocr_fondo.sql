-- 421 · Canal de facturas: estado `duplicado` + índice de lecturas atascadas.
-- Aditivo e idempotente. Preview aplica la cadena desde vacío; en producción
-- hay que correrla en el SQL Editor / pipeline al publicar.
--
-- 1) El CHECK de estados admite `duplicado` (OCR/Telegram cierra fotos repetidas
--    sin usar `error`, que ensuciaba la bandeja de fallos reales).
-- 2) Los índices únicos de RIF+número (y nombre+número sin RIF) excluyen
--    `duplicado` y `rechazado`, igual que `error`, para no bloquear una carga
--    válida posterior.
-- 3) Índice parcial para rescatar filas `procesando` (> 5 min: webhook, cola, cron diario).

alter table public.ci_facturas_canal_pendientes
  drop constraint if exists ci_facturas_canal_pendientes_estado_check;

alter table public.ci_facturas_canal_pendientes
  add constraint ci_facturas_canal_pendientes_estado_check
  check (estado in (
    'recibido',
    'pendiente',
    'procesando',
    'extraido',
    'aprobado_sistema',
    'confirmado',
    'rechazado',
    'duplicado',
    'error',
    'error_ocr'
  ));

drop index if exists public.uq_facturas_canal_rif_numero;
create unique index uq_facturas_canal_rif_numero
  on public.ci_facturas_canal_pendientes (
    upper(regexp_replace(coalesce(extracted->>'supplier_rif', ''), '[^A-Za-z0-9]', '', 'g')),
    upper(regexp_replace(coalesce(extracted->>'invoice_number', ''), '[^A-Za-z0-9]', '', 'g'))
  )
  where coalesce(estado, '') not in ('error', 'duplicado', 'rechazado')
    and coalesce(extracted->>'supplier_rif', '') <> ''
    and coalesce(extracted->>'invoice_number', '') <> ''
    and upper(regexp_replace(coalesce(extracted->>'supplier_rif', ''), '[^A-Za-z0-9]', '', 'g'))
        not in ('SR', 'SINRIF', 'SINR', '0')
    and upper(regexp_replace(coalesce(extracted->>'invoice_number', ''), '[^A-Za-z0-9]', '', 'g'))
        not in ('SN', 'SI', 'NO', '0', 'EMGSN', 'NESN', 'INGSN', 'EMGSI', 'NESI');

drop index if exists public.uq_facturas_canal_nombre_numero_sin_rif;
create unique index uq_facturas_canal_nombre_numero_sin_rif
  on public.ci_facturas_canal_pendientes (
    upper(regexp_replace(coalesce(extracted->>'supplier_name', ''), '[^A-Za-z0-9]', '', 'g')),
    upper(regexp_replace(coalesce(extracted->>'invoice_number', ''), '[^A-Za-z0-9]', '', 'g'))
  )
  where coalesce(estado, '') not in ('error', 'duplicado', 'rechazado')
    and (
      coalesce(extracted->>'supplier_rif', '') = ''
      or upper(regexp_replace(coalesce(extracted->>'supplier_rif', ''), '[^A-Za-z0-9]', '', 'g'))
         in ('SR', 'SINRIF', 'SINR', '0')
    )
    and coalesce(extracted->>'supplier_name', '') <> ''
    and coalesce(extracted->>'invoice_number', '') <> ''
    and upper(regexp_replace(coalesce(extracted->>'invoice_number', ''), '[^A-Za-z0-9]', '', 'g'))
        not in ('SN', 'SI', 'NO', '0', 'EMGSN', 'NESN', 'INGSN', 'EMGSI', 'NESI');

create index if not exists idx_ci_facturas_canal_procesando_updated
  on public.ci_facturas_canal_pendientes (updated_at)
  where estado = 'procesando';

comment on column public.ci_facturas_canal_pendientes.estado is
  'recibido/pendiente/procesando/extraido/aprobado_sistema/confirmado/rechazado/duplicado/error/error_ocr. duplicado = mismo RIF+número (no es un fallo de lectura).';

notify pgrst, 'reload schema';
