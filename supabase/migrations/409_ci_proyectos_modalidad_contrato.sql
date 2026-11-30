-- Modalidad de contrato por obra (CCO).
-- null = administración delegada (comportamiento actual).
-- Sin backfill: cada obra se asigna aparte.

alter table public.ci_proyectos
  add column if not exists modalidad_contrato text;

alter table public.ci_proyectos
  drop constraint if exists ci_proyectos_modalidad_contrato_check;

alter table public.ci_proyectos
  add constraint ci_proyectos_modalidad_contrato_check
  check (
    modalidad_contrato is null
    or modalidad_contrato in ('administracion_delegada', 'contrato_cerrado')
  );

comment on column public.ci_proyectos.modalidad_contrato is
  'administracion_delegada (default si null) o contrato_cerrado. El monto de contrato cerrado se guarda en obra_precio_venta_usd.';

notify pgrst, 'reload schema';
