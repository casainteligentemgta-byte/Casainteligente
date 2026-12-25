-- 451 · Asistencia facial: permitir origen 'planilla' en la asistencia diaria canónica
--
-- Al aprobar la planilla semanal (asistencia facial / Hikvision), las celdas se vuelcan a
-- rrhh_asistencias_diarias con origen = 'planilla', que es lo que lee la nómina semanal.
-- Idempotente. NO APLICAR en producción desde este PR: solo el archivo.

do $$
declare
  def text;
begin
  if to_regclass('public.rrhh_asistencias_diarias') is null then
    raise notice '451: rrhh_asistencias_diarias no existe; se omite';
    return;
  end if;

  select pg_get_constraintdef(oid) into def
  from pg_constraint
  where conname = 'rrhh_asistencias_diarias_origen_check'
    and conrelid = 'public.rrhh_asistencias_diarias'::regclass;

  if def is not null and def like '%planilla%' then
    return;
  end if;

  if def is not null then
    execute 'alter table public.rrhh_asistencias_diarias drop constraint rrhh_asistencias_diarias_origen_check';
  end if;

  execute $c$
    alter table public.rrhh_asistencias_diarias
      add constraint rrhh_asistencias_diarias_origen_check
      check (origen in (
        'manual_rrhh', 'telegram_maestro', 'calculado_iot',
        'web', 'offline', 'api', 'capataz', 'planilla'
      ))
  $c$;
end $$;
