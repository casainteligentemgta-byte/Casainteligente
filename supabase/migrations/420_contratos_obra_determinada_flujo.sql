-- 420 · Contrato Individual de Trabajo por Obra Determinada (CALIFICADO / AYUDANTE)
-- Extiende el flujo existente de ci_contratos_empleado_obra (tokens, PDF, RRHH)
-- con estados de envío/firma, datos del Excel y RLS por entidad.

-- Empresa / representante (si faltan)
alter table public.ci_entidades
  add column if not exists rep_legal_estado_civil text,
  add column if not exists rep_legal_nacionalidad text,
  add column if not exists rep_legal_genero text;

-- Obra: sindicato, acta convenio, expediente
alter table public.ci_proyectos
  add column if not exists expediente_obra text,
  add column if not exists sindicato_convenio text,
  add column if not exists acta_convenio_fecha date;

comment on column public.ci_proyectos.expediente_obra is
  'Número de expediente de la obra para el encabezado del contrato individual.';
comment on column public.ci_proyectos.sindicato_convenio is
  'Sindicato firmante del Acta Convenio (cláusula SEXTA, parágrafo).';
comment on column public.ci_proyectos.acta_convenio_fecha is
  'Fecha del Acta Convenio con el sindicato.';

-- Expediente del trabajador
alter table public.ci_empleados
  add column if not exists email text,
  add column if not exists sexo text;

-- Contrato: flujo de envío, firma en pantalla y contrafirma
alter table public.ci_contratos_empleado_obra
  add column if not exists categoria_contrato text,
  add column if not exists plantilla_codigo text,
  add column if not exists lote_id uuid,
  add column if not exists datos_trabajador jsonb not null default '{}'::jsonb,
  add column if not exists salario_basico_diario_ves numeric,
  add column if not exists visto_at timestamptz,
  add column if not exists correccion_solicitada_at timestamptz,
  add column if not exists correccion_mensaje text,
  add column if not exists consentimiento_lopd_at timestamptz,
  add column if not exists firma_trabajador_at timestamptz,
  add column if not exists firma_trabajador_png_path text,
  add column if not exists cedula_confirmacion text,
  add column if not exists firma_ip text,
  add column if not exists firma_user_agent text,
  add column if not exists email_enviado_at timestamptz,
  add column if not exists contrafirma_at timestamptz,
  add column if not exists contrafirma_storage_path text,
  add column if not exists contrafirmado_por uuid references auth.users (id) on delete set null;

alter table public.ci_contratos_empleado_obra
  drop constraint if exists ci_contratos_empleado_obra_categoria_check;
alter table public.ci_contratos_empleado_obra
  add constraint ci_contratos_empleado_obra_categoria_check
  check (categoria_contrato is null or categoria_contrato in ('CALIFICADO', 'AYUDANTE'));

create index if not exists idx_ci_contratos_obra_lote
  on public.ci_contratos_empleado_obra (lote_id)
  where lote_id is not null;
create index if not exists idx_ci_contratos_obra_obra_estado
  on public.ci_contratos_empleado_obra (obra_id, estado_contrato);

comment on column public.ci_contratos_empleado_obra.estado_contrato is
  'generado | enviado | visto | correccion_solicitada | firmado_por_trabajador | contrafirmado | (legado: generado_pendiente, aceptado_digital, firmado_y_archivado, firmado_electronico, firmado_activo).';

-- RLS: solo personal con equipo.gestionar en la entidad de la obra. Anon no lee.
do $$
declare
  p record;
begin
  if to_regclass('public.ci_contratos_empleado_obra') is null then
    return;
  end if;
  if to_regprocedure('public.ci_tiene_permiso_en_entidad(text, uuid)') is null then
    raise notice 'ci_tiene_permiso_en_entidad no existe; se omiten políticas nuevas';
    return;
  end if;

  -- Se recrean todas las políticas: las antiguas using(true) para authenticated
  -- dejaban leer contratos de cualquier empresa.
  for p in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'ci_contratos_empleado_obra'
  loop
    execute format('drop policy if exists %I on public.ci_contratos_empleado_obra', p.policyname);
  end loop;

  execute 'revoke all on public.ci_contratos_empleado_obra from anon';
  execute 'grant select, insert, update on public.ci_contratos_empleado_obra to authenticated';

  execute $p$
    create policy ci_contratos_obra_select_equipo
      on public.ci_contratos_empleado_obra
      for select to authenticated
      using (
        public.ci_tiene_permiso_en_entidad(
          'equipo.gestionar',
          (select p.entidad_id from public.ci_proyectos p where p.id = coalesce(obra_id, proyecto_id))
        )
      )
  $p$;

  execute $p$
    create policy ci_contratos_obra_insert_equipo
      on public.ci_contratos_empleado_obra
      for insert to authenticated
      with check (
        public.ci_tiene_permiso_en_entidad(
          'equipo.gestionar',
          (select p.entidad_id from public.ci_proyectos p where p.id = coalesce(obra_id, proyecto_id))
        )
      )
  $p$;

  execute $p$
    create policy ci_contratos_obra_update_equipo
      on public.ci_contratos_empleado_obra
      for update to authenticated
      using (
        public.ci_tiene_permiso_en_entidad(
          'equipo.gestionar',
          (select p.entidad_id from public.ci_proyectos p where p.id = coalesce(obra_id, proyecto_id))
        )
      )
      with check (
        public.ci_tiene_permiso_en_entidad(
          'equipo.gestionar',
          (select p.entidad_id from public.ci_proyectos p where p.id = coalesce(obra_id, proyecto_id))
        )
      )
  $p$;

  execute $p$
    create policy ci_contratos_obra_delete_equipo
      on public.ci_contratos_empleado_obra
      for delete to authenticated
      using (
        public.ci_tiene_permiso_en_entidad(
          'equipo.gestionar',
          (select p.entidad_id from public.ci_proyectos p where p.id = coalesce(obra_id, proyecto_id))
        )
      )
  $p$;
end $$;

-- El obrero firma vía API (service_role + token). Storage ya restringido en 130.
notify pgrst, 'reload schema';
