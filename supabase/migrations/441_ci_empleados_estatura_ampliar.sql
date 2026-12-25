-- La estatura se guardaba en numeric(5,3) (máximo 99,999): si el candidato escribía
-- centímetros (p. ej. 170) el envío fallaba con «numeric field overflow».
-- Se amplía a numeric(6,3). La aplicación normaliza a metros y valida el rango.
alter table public.ci_empleados
  alter column estatura_m type numeric(6,3);

comment on column public.ci_empleados.estatura_m is 'Estatura en metros (la app convierte centímetros a metros).';
