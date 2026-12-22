-- 425 · Captación y contratación (Etapa 1 del módulo de nómina)
--
-- Pipeline RRHH: historial de etapas, checklist de documentos, propuesta de
-- contratación (aprueba admin/super_admin) e inscripciones parafiscales
-- (IVSS / FAOV / INCES) al marcar contratado.
--
-- Idempotente. Defensivo en Preview vacío (como PR #581).
-- NO APLICAR en producción desde este PR: solo el archivo.

-- NO toca restricciones de ci_empleados.

do $$
begin
  if to_regclass('public.ci_empleados') is null then
    raise notice '425: ci_empleados no existe; se omite el resto (base vacía)';
    return;
  end if;

  -- ── Historial de etapas ────────────────────────────────────────────────
  if to_regclass('public.rrhh_candidato_etapas') is null then
    execute $t$
      create table public.rrhh_candidato_etapas (
        id uuid primary key default gen_random_uuid(),
        empleado_id uuid not null references public.ci_empleados (id) on delete cascade,
        etapa text not null
          check (etapa in (
            'postulado', 'en_evaluacion', 'entrevista', 'documentos',
            'propuesto', 'aprobado', 'rechazado', 'contratado'
          )),
        actor_id uuid references auth.users (id) on delete set null,
        nota text,
        created_at timestamptz not null default now()
      )
    $t$;
  end if;

  -- ── Checklist de documentos ────────────────────────────────────────────
  if to_regclass('public.rrhh_candidato_documentos_check') is null then
    execute $t$
      create table public.rrhh_candidato_documentos_check (
        id uuid primary key default gen_random_uuid(),
        empleado_id uuid not null references public.ci_empleados (id) on delete cascade,
        tipo text not null
          check (tipo in (
            'cedula', 'rif', 'certificados', 'antecedentes_penales', 'examen_preempleo'
          )),
        estado text not null default 'pendiente'
          check (estado in ('pendiente', 'cargado', 'validado')),
        storage_path text,
        validated_by uuid references auth.users (id) on delete set null,
        validated_at timestamptz,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        unique (empleado_id, tipo)
      )
    $t$;
  end if;

  -- ── Contrataciones ─────────────────────────────────────────────────────
  if to_regclass('public.rrhh_contrataciones') is null then
    execute $t$
      create table public.rrhh_contrataciones (
        id uuid primary key default gen_random_uuid(),
        empleado_id uuid not null references public.ci_empleados (id) on delete cascade,
        recruitment_need_id uuid,
        proyecto_id uuid,
        entidad_id uuid,
        categoria text
          check (categoria is null or categoria in ('CALIFICADO', 'AYUDANTE')),
        fecha_inicio date,
        estado text not null default 'propuesto'
          check (estado in ('propuesto', 'aprobado', 'rechazado', 'contratado')),
        aprobado_por uuid references auth.users (id) on delete set null,
        aprobado_at timestamptz,
        contrato_id uuid,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )
    $t$;
  end if;

  -- ── Parafiscales ───────────────────────────────────────────────────────
  if to_regclass('public.rrhh_inscripciones_parafiscales') is null then
    execute $t$
      create table public.rrhh_inscripciones_parafiscales (
        id uuid primary key default gen_random_uuid(),
        empleado_id uuid not null references public.ci_empleados (id) on delete cascade,
        organismo text not null check (organismo in ('IVSS', 'FAOV', 'INCES')),
        estado text not null default 'pendiente'
          check (estado in ('pendiente', 'inscrito', 'no_aplica')),
        fecha date,
        numero text,
        soporte_path text,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        unique (empleado_id, organismo)
      )
    $t$;
  end if;
end $$;

-- FKs opcionales (tablas que en Preview vacío podrían faltar)
do $$
begin
  if to_regclass('public.rrhh_contrataciones') is null then
    return;
  end if;

  if to_regclass('public.recruitment_needs') is not null
     and not exists (
       select 1 from pg_constraint
       where conname = 'rrhh_contrataciones_need_fkey'
         and conrelid = 'public.rrhh_contrataciones'::regclass
     ) then
    execute $c$
      alter table public.rrhh_contrataciones
        add constraint rrhh_contrataciones_need_fkey
        foreign key (recruitment_need_id) references public.recruitment_needs (id) on delete set null
    $c$;
  end if;

  if to_regclass('public.ci_proyectos') is not null
     and not exists (
       select 1 from pg_constraint
       where conname = 'rrhh_contrataciones_proyecto_fkey'
         and conrelid = 'public.rrhh_contrataciones'::regclass
     ) then
    execute $c$
      alter table public.rrhh_contrataciones
        add constraint rrhh_contrataciones_proyecto_fkey
        foreign key (proyecto_id) references public.ci_proyectos (id) on delete set null
    $c$;
  end if;

  if to_regclass('public.ci_entidades') is not null
     and not exists (
       select 1 from pg_constraint
       where conname = 'rrhh_contrataciones_entidad_fkey'
         and conrelid = 'public.rrhh_contrataciones'::regclass
     ) then
    execute $c$
      alter table public.rrhh_contrataciones
        add constraint rrhh_contrataciones_entidad_fkey
        foreign key (entidad_id) references public.ci_entidades (id) on delete set null
    $c$;
  end if;

  if to_regclass('public.ci_contratos_empleado_obra') is not null
     and not exists (
       select 1 from pg_constraint
       where conname = 'rrhh_contrataciones_contrato_fkey'
         and conrelid = 'public.rrhh_contrataciones'::regclass
     ) then
    execute $c$
      alter table public.rrhh_contrataciones
        add constraint rrhh_contrataciones_contrato_fkey
        foreign key (contrato_id) references public.ci_contratos_empleado_obra (id) on delete set null
    $c$;
  end if;
end $$;

do $$
begin
  if to_regclass('public.rrhh_candidato_etapas') is not null then
    execute 'create index if not exists idx_rrhh_candidato_etapas_empleado on public.rrhh_candidato_etapas (empleado_id, created_at desc)';
    execute 'create index if not exists idx_rrhh_candidato_etapas_etapa on public.rrhh_candidato_etapas (etapa, created_at desc)';
    execute $c$comment on table public.rrhh_candidato_etapas is
      'Historial de etapa del candidato (ci_empleados): postulado → contratado.'$c$;
  end if;
  if to_regclass('public.rrhh_candidato_documentos_check') is not null then
    execute 'create index if not exists idx_rrhh_candidato_docs_empleado on public.rrhh_candidato_documentos_check (empleado_id)';
    execute $c$comment on table public.rrhh_candidato_documentos_check is
      'Checklist de documentos de contratación; archivos en bucket privado worker-docs.'$c$;
  end if;
  if to_regclass('public.rrhh_contrataciones') is not null then
    execute 'create index if not exists idx_rrhh_contrataciones_empleado on public.rrhh_contrataciones (empleado_id, created_at desc)';
    execute 'create index if not exists idx_rrhh_contrataciones_estado on public.rrhh_contrataciones (estado, entidad_id)';
    execute $c$comment on table public.rrhh_contrataciones is
      'Propuesta de contratación; el contrato se genera solo tras aprobación admin/super_admin.'$c$;
  end if;
  if to_regclass('public.rrhh_inscripciones_parafiscales') is not null then
    execute 'create index if not exists idx_rrhh_parafiscales_empleado on public.rrhh_inscripciones_parafiscales (empleado_id)';
    execute $c$comment on table public.rrhh_inscripciones_parafiscales is
      'IVSS / FAOV / INCES pendientes al marcar contratado. RRHH las cierra a mano.'$c$;
  end if;
end $$;

-- Sembrar parafiscales al pasar a contratado
create or replace function public.rrhh_seed_parafiscales_al_contratar()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.estado = 'contratado'
     and (tg_op = 'INSERT' or old.estado is distinct from 'contratado') then
    insert into public.rrhh_inscripciones_parafiscales (empleado_id, organismo, estado)
    values
      (new.empleado_id, 'IVSS', 'pendiente'),
      (new.empleado_id, 'FAOV', 'pendiente'),
      (new.empleado_id, 'INCES', 'pendiente')
    on conflict (empleado_id, organismo) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists tr_rrhh_seed_parafiscales on public.rrhh_contrataciones;
do $$
begin
  if to_regclass('public.rrhh_contrataciones') is not null then
    execute $t$
      create trigger tr_rrhh_seed_parafiscales
        after insert or update of estado on public.rrhh_contrataciones
        for each row execute function public.rrhh_seed_parafiscales_al_contratar()
    $t$;
  end if;
end $$;

revoke execute on function public.rrhh_seed_parafiscales_al_contratar() from public, anon;
grant execute on function public.rrhh_seed_parafiscales_al_contratar() to authenticated, service_role;

-- ── RLS ──────────────────────────────────────────────────────────────────
do $$
declare
  t text;
  tablas text[] := array[
    'rrhh_candidato_etapas',
    'rrhh_candidato_documentos_check',
    'rrhh_contrataciones',
    'rrhh_inscripciones_parafiscales'
  ];
  p record;
begin
  if to_regprocedure('public.ci_tiene_permiso_en_entidad(text, uuid)') is null then
    raise notice '425: ci_tiene_permiso_en_entidad no existe; se omiten políticas';
    return;
  end if;

  foreach t in array tablas loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;

    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke all on public.%I from public', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);

    for p in
      select policyname from pg_policies
      where schemaname = 'public' and tablename = t
    loop
      execute format('drop policy if exists %I on public.%I', p.policyname, t);
    end loop;
  end loop;

  if to_regclass('public.rrhh_candidato_etapas') is not null then
    execute $p$
      create policy rrhh_candidato_etapas_all_equipo
        on public.rrhh_candidato_etapas
        for all to authenticated
        using (
          public.ci_tiene_permiso_en_entidad(
            'equipo.gestionar',
            (select e.entidad_id from public.ci_empleados e where e.id = empleado_id)
          )
        )
        with check (
          public.ci_tiene_permiso_en_entidad(
            'equipo.gestionar',
            (select e.entidad_id from public.ci_empleados e where e.id = empleado_id)
          )
        )
    $p$;
  end if;

  if to_regclass('public.rrhh_candidato_documentos_check') is not null then
    execute $p$
      create policy rrhh_candidato_docs_all_equipo
        on public.rrhh_candidato_documentos_check
        for all to authenticated
        using (
          public.ci_tiene_permiso_en_entidad(
            'equipo.gestionar',
            (select e.entidad_id from public.ci_empleados e where e.id = empleado_id)
          )
        )
        with check (
          public.ci_tiene_permiso_en_entidad(
            'equipo.gestionar',
            (select e.entidad_id from public.ci_empleados e where e.id = empleado_id)
          )
        )
    $p$;
  end if;

  if to_regclass('public.rrhh_contrataciones') is not null then
    execute $p$
      create policy rrhh_contrataciones_all_equipo
        on public.rrhh_contrataciones
        for all to authenticated
        using (public.ci_tiene_permiso_en_entidad('equipo.gestionar', entidad_id))
        with check (public.ci_tiene_permiso_en_entidad('equipo.gestionar', entidad_id))
    $p$;
  end if;

  if to_regclass('public.rrhh_inscripciones_parafiscales') is not null then
    execute $p$
      create policy rrhh_parafiscales_all_equipo
        on public.rrhh_inscripciones_parafiscales
        for all to authenticated
        using (
          public.ci_tiene_permiso_en_entidad(
            'equipo.gestionar',
            (select e.entidad_id from public.ci_empleados e where e.id = empleado_id)
          )
        )
        with check (
          public.ci_tiene_permiso_en_entidad(
            'equipo.gestionar',
            (select e.entidad_id from public.ci_empleados e where e.id = empleado_id)
          )
        )
    $p$;
  end if;
end $$;

notify pgrst, 'reload schema';
