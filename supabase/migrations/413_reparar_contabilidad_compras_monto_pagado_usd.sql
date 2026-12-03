-- 413 · Reparar contabilidad_compras.monto_pagado_usd (275 quedó registrada sin ejecutarse).
--
-- Mismo origen que 411: el realineado de schema_migrations del 03-10-2026 marcó la 275
-- como aplicada sin correrla. Sin esta columna, la pestaña «Deudas» del CCO
-- (lib/contabilidad/cco/cargarDeudas.ts) cae en su rama de compatibilidad y muestra
-- 0 gastos pendientes aunque los haya, y el Libro Maestro / carga de cuadro no guardan
-- el monto pagado.
--
-- Solo agrega una columna nullable. No toca filas.

alter table public.contabilidad_compras
  add column if not exists monto_pagado_usd numeric(18, 4);

comment on column public.contabilidad_compras.monto_pagado_usd is
  'Monto pagado en USD (CCO V4 / CSV maestro). Null = no informado; UI puede inferir por cco_estado.';

notify pgrst, 'reload schema';
