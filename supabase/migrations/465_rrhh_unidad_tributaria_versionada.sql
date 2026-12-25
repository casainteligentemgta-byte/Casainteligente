-- 465: unidad tributaria versionada por fecha, con modo de cálculo.
-- Idempotente. No se aplica a producción desde el PR.
-- Semilla: Bs. 43,00 en modo fijo, vigente desde el 02/06/2025 (Providencia SENIAT publicada en la
-- Gaceta Oficial N° 43.140 del 02/06/2025, que reajustó la UT de Bs. 9,00 a Bs. 43,00), hasta nueva vigencia.

alter table public.rrhh_islr_parametros
  add column if not exists ut_modo text not null default 'fijo';

alter table public.rrhh_islr_parametros
  drop constraint if exists rrhh_islr_parametros_ut_modo_check;
alter table public.rrhh_islr_parametros
  add constraint rrhh_islr_parametros_ut_modo_check check (ut_modo in ('fijo', 'tasa_bcv_moneda_mayor'));

-- Modo «tasa BCV moneda mayor valor»: el CRM solo guarda la tasa BCV del dólar, así que la tasa del euro
-- (Bs. por 1 EUR) se indica a mano en esta columna.
alter table public.rrhh_islr_parametros
  add column if not exists ut_tasa_bcv_moneda_mayor_ves numeric(18, 6)
  check (ut_tasa_bcv_moneda_mayor_ves is null or ut_tasa_bcv_moneda_mayor_ves > 0);

comment on column public.rrhh_islr_parametros.ut_modo is
  'fijo = unidad_tributaria_ves en Bs.; tasa_bcv_moneda_mayor = la UT es la tasa BCV de la moneda de mayor valor (hoy el euro), indicada a mano.';
comment on column public.rrhh_islr_parametros.ut_tasa_bcv_moneda_mayor_ves is
  'Tasa BCV en Bs. de la moneda de mayor valor (euro), escrita a mano. Se usa como UT cuando ut_modo = tasa_bcv_moneda_mayor.';

insert into public.rrhh_islr_parametros (vigente_desde, unidad_tributaria_ves, ut_modo, notas)
values (
  '2025-06-02',
  43,
  'fijo',
  'UT Bs. 43,00 según Providencia SENIAT, Gaceta Oficial N° 43.140 del 02/06/2025. Vigente hasta nueva providencia. La reforma del Código Orgánico Tributario aprobada el 21/12/2026 está pendiente de publicación y podría cambiar la UT desde el 31/12/2026: agregar entonces una nueva vigencia.'
)
on conflict (vigente_desde) do nothing;
