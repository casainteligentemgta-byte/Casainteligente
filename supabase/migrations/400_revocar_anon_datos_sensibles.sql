-- Defensa en profundidad: quita grants de `anon` en sueldos, nómina, roles y
-- dinero. Las políticas ya son TO authenticated (anon no leía filas); un cambio
-- de política o una vista definer no debe reabrir esto al público.
--
-- No toca ci_empleados ni ci_hojas_vida (enlace del candidato).
-- No reescribe datos. Idempotente.
-- Preview: varias tablas de esta lista se crearon fuera de migraciones en prod.

do $$
declare
  t text;
  tablas text[] := array[
    'ci_labor_salary_history',
    'ci_labor_benefit_configs',
    'ci_tabulador_salarial',
    'ci_nomina_items',
    'ci_nomina_periodos',
    'ci_prestaciones_adelantos',
    'ci_inyecciones_capital',
    'ci_usuarios_roles',
    'ci_rol_permisos',
    'ci_proyecto_admin_historial',
    'obreros_transferencia_dinero',
    'registros_gastos',
    'registros_gastos_staging',
    'employees'
  ];
begin
  foreach t in array tablas loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke all on table public.%I from anon', t);
    end if;
  end loop;

  if to_regclass('public.products_lectura') is not null then
    -- Vista de catálogo: solo lectura. El enmascarado de costo exige security_invoker=false
    -- (migración 398); no se cambia. Sí se quitan writes que no deberían existir.
    execute 'revoke all on table public.products_lectura from anon';
    execute 'revoke all on table public.products_lectura from public';
    execute 'revoke insert, update, delete, truncate on table public.products_lectura from authenticated';
    execute 'grant select on table public.products_lectura to authenticated';
  end if;
end $$;

notify pgrst, 'reload schema';
