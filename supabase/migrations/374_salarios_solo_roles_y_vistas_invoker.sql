-- Salarios y datos personales: restringir lectura por rol y respetar RLS en vistas.
--
-- Hallazgos:
--  * ci_labor_salary_history y ci_labor_benefit_configs tenían política SELECT con
--    `using true`: cualquier usuario autenticado podía leer salarios.
--  * Las vistas del esquema public son propiedad de postgres y no tenían
--    security_invoker, así que ejecutaban con permisos del dueño y saltaban el RLS
--    de las tablas base (cédulas, celulares, salarios).
--
-- Decisión: mismos roles y alcance que «Aislamiento estricto de proyectos por Entidad
-- y Rol» en ci_proyectos. super_admin ve todas las filas. entidad_admin, director y
-- rrhh solo ven salarios/beneficios de trabajadores de su entidad
-- (ci_empleados.entidad_id vía worker_id). Las vistas pasan a security_invoker = true.

-- Preview: el enum y get_auth_user_context se crearon fuera de migraciones en prod.
do $$
begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where n.nspname = 'public' and t.typname = 'ci_rol_sistema') then
    create type public.ci_rol_sistema as enum (
      'super_admin', 'entidad_admin', 'director', 'rrhh',
      'pm_obra', 'contador', 'comprador', 'almacen_central', 'solo_lectura', 'cco_lectura'
    );
  end if;
end $$;

create or replace function public.get_auth_user_context()
returns table (out_rol public.ci_rol_sistema, out_entidad_id uuid)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return query
  select ur.rol::public.ci_rol_sistema, ur.entidad_id
  from public.ci_usuarios_roles ur
  where ur.usuario_id = auth.uid()
  limit 1;
exception
  when others then
    return;
end;
$$;

-- 1) Salarios y beneficios: rol autorizado + alcance de entidad.
DROP POLICY IF EXISTS ci_labor_salary_history_select_auth ON public.ci_labor_salary_history;
DROP POLICY IF EXISTS ci_labor_salary_history_select_roles ON public.ci_labor_salary_history;
CREATE POLICY ci_labor_salary_history_select_roles ON public.ci_labor_salary_history
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.get_auth_user_context() uc(out_rol, out_entidad_id)
      WHERE uc.out_rol = 'super_admin'::public.ci_rol_sistema
         OR (
           uc.out_entidad_id = (
             SELECT e.entidad_id
             FROM public.ci_empleados e
             WHERE e.id = ci_labor_salary_history.worker_id
           )
           AND uc.out_rol = ANY (ARRAY[
             'entidad_admin'::public.ci_rol_sistema,
             'director'::public.ci_rol_sistema,
             'rrhh'::public.ci_rol_sistema
           ])
         )
    )
  );

DROP POLICY IF EXISTS ci_labor_benefit_configs_select_auth ON public.ci_labor_benefit_configs;
DROP POLICY IF EXISTS ci_labor_benefit_configs_select_roles ON public.ci_labor_benefit_configs;
CREATE POLICY ci_labor_benefit_configs_select_roles ON public.ci_labor_benefit_configs
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.get_auth_user_context() uc(out_rol, out_entidad_id)
      WHERE uc.out_rol = 'super_admin'::public.ci_rol_sistema
         OR (
           uc.out_entidad_id = (
             SELECT e.entidad_id
             FROM public.ci_empleados e
             WHERE e.id = ci_labor_benefit_configs.worker_id
           )
           AND uc.out_rol = ANY (ARRAY[
             'entidad_admin'::public.ci_rol_sistema,
             'director'::public.ci_rol_sistema,
             'rrhh'::public.ci_rol_sistema
           ])
         )
    )
  );

-- 2) Vistas: respetan el RLS de la tabla base del usuario que consulta.
do $$
declare
  v text;
begin
  foreach v in array array[
    'workers', 'salary_history', 'benefit_configs', 'ci_personal_activos',
    'ci_postulantes_reclutamiento', 'documentos_por_vencer', 'global_labor_overview',
    'ci_compras', 'hojas_vida', 'composicion', 'vista_cuadro_procuras', 'insumos'
  ] loop
    if to_regclass('public.' || v) is not null then
      execute format('alter view public.%I set (security_invoker = true)', v);
    end if;
  end loop;
end $$;
