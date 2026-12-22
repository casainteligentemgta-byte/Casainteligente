-- 427 · Ficha del trabajador + asistencia diaria (Etapa 2 del módulo de nómina)
--
-- Tabla canónica: public.rrhh_asistencias_diarias (se extiende; no se crea otra
-- paralela). Inventario y justificación en el cuerpo del PR.
--
-- También: RLS de rrhh_accesos_obra; revocar EXECUTE de
-- rrhh_seed_parafiscales_al_contratar a authenticated; search_path de triggers
-- de nómina.
--
-- Idempotente. Defensivo en Preview vacío.
-- NO APLICAR en producción desde este PR: solo el archivo.

-- ── Seguridad: seed de parafiscales (trigger) ────────────────────────────
-- SECURITY DEFINER + EXECUTE authenticated = RPC /rest/v1/rpc. El trigger
-- sigue funcionando sin GRANT a authenticated.
do $$
begin
  if to_regprocedure('public.rrhh_seed_parafiscales_al_contratar()') is not null then
    execute $f$
      alter function public.rrhh_seed_parafiscales_al_contratar()
        set search_path = public, pg_temp
    $f$;
    execute 'revoke execute on function public.rrhh_seed_parafiscales_al_contratar() from public';
    execute 'revoke execute on function public.rrhh_seed_parafiscales_al_contratar() from anon';
    execute 'revoke execute on function public.rrhh_seed_parafiscales_al_contratar() from authenticated';
    execute 'grant execute on function public.rrhh_seed_parafiscales_al_contratar() to service_role';
  end if;
end $$;

-- ── search_path de triggers de nómina ────────────────────────────────────
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'actualizar_updated_at_ci_config_nomina',
        'actualizar_updated_at_ci_nomina_periodos',
        'actualizar_updated_at_ci_nomina_obra_periodos'
      )
  loop
    execute format('alter function %s set search_path = public, pg_temp', r.sig);
  end loop;
end $$;

-- ── Tabla canónica (si Preview no la tiene) ──────────────────────────────
do $$
begin
  if to_regclass('public.ci_empleados') is null then
    raise notice '427: ci_empleados no existe; se omite asistencia';
    return;
  end if;

  if to_regclass('public.rrhh_asistencias_diarias') is null then
    execute $t$
      create table public.rrhh_asistencias_diarias (
        id uuid primary key default gen_random_uuid(),
        empleado_id uuid not null references public.ci_empleados (id) on delete cascade,
        proyecto_id uuid not null,
        fecha date not null,
        primera_entrada timestamptz,
        ultima_salida timestamptz,
        horas_efectivas numeric(6,2),
        status_asistencia text not null default 'completo',
        origen text not null default 'manual_rrhh',
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )
    $t$;
  end if;
end $$;

-- FK proyecto_id → ci_proyectos (en prod apuntaba a projects, tabla vacía)
do $$
begin
  if to_regclass('public.rrhh_asistencias_diarias') is null then
    return;
  end if;

  if exists (
    select 1 from pg_constraint
    where conname = 'rrhh_asistencias_diarias_proyecto_id_fkey'
      and conrelid = 'public.rrhh_asistencias_diarias'::regclass
  ) then
    if not exists (
      select 1
      from pg_constraint c
      join pg_class ref on ref.oid = c.confrelid
      where c.conname = 'rrhh_asistencias_diarias_proyecto_id_fkey'
        and ref.relname = 'ci_proyectos'
    ) then
      execute 'alter table public.rrhh_asistencias_diarias drop constraint rrhh_asistencias_diarias_proyecto_id_fkey';
    end if;
  end if;

  if to_regclass('public.ci_proyectos') is not null
     and not exists (
       select 1 from pg_constraint
       where conname = 'rrhh_asistencias_diarias_proyecto_id_fkey'
         and conrelid = 'public.rrhh_asistencias_diarias'::regclass
     ) then
    execute $c$
      alter table public.rrhh_asistencias_diarias
        add constraint rrhh_asistencias_diarias_proyecto_id_fkey
        foreign key (proyecto_id) references public.ci_proyectos (id) on delete cascade
    $c$;
  end if;
end $$;

-- Columnas Etapa 2
do $$
begin
  if to_regclass('public.rrhh_asistencias_diarias') is null then
    return;
  end if;
  execute 'alter table public.rrhh_asistencias_diarias add column if not exists obra_id uuid';
  execute 'alter table public.rrhh_asistencias_diarias add column if not exists estado text';
  execute 'alter table public.rrhh_asistencias_diarias add column if not exists horas_extra numeric(6,2) not null default 0';
  execute 'alter table public.rrhh_asistencias_diarias add column if not exists horas_nocturnas numeric(6,2) not null default 0';
  execute 'alter table public.rrhh_asistencias_diarias add column if not exists nocturno boolean not null default false';
  execute 'alter table public.rrhh_asistencias_diarias add column if not exists nota text';
  execute 'alter table public.rrhh_asistencias_diarias add column if not exists feriado boolean not null default false';
  execute 'alter table public.rrhh_asistencias_diarias add column if not exists client_uuid uuid';
  execute 'alter table public.rrhh_asistencias_diarias add column if not exists registrado_por uuid';
end $$;

do $$
begin
  if to_regclass('public.rrhh_asistencias_diarias') is null then
    return;
  end if;

  if to_regclass('public.obras') is not null
     and not exists (
       select 1 from pg_constraint
       where conname = 'rrhh_asistencias_diarias_obra_fkey'
         and conrelid = 'public.rrhh_asistencias_diarias'::regclass
     ) then
    execute $c$
      alter table public.rrhh_asistencias_diarias
        add constraint rrhh_asistencias_diarias_obra_fkey
        foreign key (obra_id) references public.obras (id) on delete set null
    $c$;
  end if;

  if to_regclass('auth.users') is not null
     and not exists (
       select 1 from pg_constraint
       where conname = 'rrhh_asistencias_diarias_registrado_por_fkey'
         and conrelid = 'public.rrhh_asistencias_diarias'::regclass
     ) then
    execute $c$
      alter table public.rrhh_asistencias_diarias
        add constraint rrhh_asistencias_diarias_registrado_por_fkey
        foreign key (registrado_por) references auth.users (id) on delete set null
    $c$;
  end if;
end $$;

-- estado canónico (presente / ausente / permiso / reposo / falta injustificada)
do $$
begin
  if to_regclass('public.rrhh_asistencias_diarias') is null then
    return;
  end if;
  execute $u$
    update public.rrhh_asistencias_diarias
    set estado = case status_asistencia
      when 'falta' then 'falta_injustificada'
      when 'medio_turno' then 'permiso'
      else 'presente'
    end
    where estado is null
  $u$;
  execute 'alter table public.rrhh_asistencias_diarias alter column estado set default ''presente''';
  execute 'update public.rrhh_asistencias_diarias set estado = ''presente'' where estado is null';
end $$;

do $$
begin
  if to_regclass('public.rrhh_asistencias_diarias') is null then
    return;
  end if;
  begin
    alter table public.rrhh_asistencias_diarias alter column estado set not null;
  exception when others then
    null;
  end;

  if exists (
    select 1 from pg_constraint
    where conname = 'rrhh_asistencias_diarias_estado_check'
      and conrelid = 'public.rrhh_asistencias_diarias'::regclass
  ) then
    execute 'alter table public.rrhh_asistencias_diarias drop constraint rrhh_asistencias_diarias_estado_check';
  end if;
  execute $c$
    alter table public.rrhh_asistencias_diarias
      add constraint rrhh_asistencias_diarias_estado_check
      check (estado in ('presente', 'ausente', 'permiso', 'reposo', 'falta_injustificada'))
  $c$;

  -- origen: ampliar valores para capataz / cola offline
  if exists (
    select 1 from pg_constraint
    where conname = 'rrhh_asistencias_diarias_origen_check'
      and conrelid = 'public.rrhh_asistencias_diarias'::regclass
  ) then
    execute 'alter table public.rrhh_asistencias_diarias drop constraint rrhh_asistencias_diarias_origen_check';
  end if;
  execute $c$
    alter table public.rrhh_asistencias_diarias
      add constraint rrhh_asistencias_diarias_origen_check
      check (origen in (
        'manual_rrhh', 'telegram_maestro', 'calculado_iot',
        'web', 'offline', 'api', 'capataz'
      ))
  $c$;

  -- status_asistencia legado: ampliar para no romper filas nuevas
  if exists (
    select 1 from pg_constraint
    where conname = 'rrhh_asistencias_diarias_status_asistencia_check'
      and conrelid = 'public.rrhh_asistencias_diarias'::regclass
  ) then
    execute 'alter table public.rrhh_asistencias_diarias drop constraint rrhh_asistencias_diarias_status_asistencia_check';
  end if;
  execute $c$
    alter table public.rrhh_asistencias_diarias
      add constraint rrhh_asistencias_diarias_status_asistencia_check
      check (status_asistencia in (
        'completo', 'falta', 'medio_turno', 'sobretiempo',
        'presente', 'ausente', 'permiso', 'reposo', 'falta_injustificada'
      ))
  $c$;
end $$;

-- sitio_id = coalesce(obra_id, proyecto_id) para upsert idempotente
do $$
begin
  if to_regclass('public.rrhh_asistencias_diarias') is null then
    return;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'rrhh_asistencias_diarias'
      and column_name = 'sitio_id'
  ) then
    execute $c$
      alter table public.rrhh_asistencias_diarias
        add column sitio_id uuid
        generated always as (coalesce(obra_id, proyecto_id)) stored
    $c$;
  end if;

  -- unique viejo (empleado, proyecto, fecha) → (empleado, sitio, fecha)
  if exists (
    select 1 from pg_constraint
    where conname = 'rrhh_asistencias_diarias_empleado_id_proyecto_id_fecha_key'
      and conrelid = 'public.rrhh_asistencias_diarias'::regclass
  ) then
    execute 'alter table public.rrhh_asistencias_diarias drop constraint rrhh_asistencias_diarias_empleado_id_proyecto_id_fecha_key';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'rrhh_asistencias_diarias_empleado_sitio_fecha_key'
      and conrelid = 'public.rrhh_asistencias_diarias'::regclass
  ) then
    execute $c$
      alter table public.rrhh_asistencias_diarias
        add constraint rrhh_asistencias_diarias_empleado_sitio_fecha_key
        unique (empleado_id, sitio_id, fecha)
    $c$;
  end if;
end $$;

do $$
begin
  if to_regclass('public.rrhh_asistencias_diarias') is null then
    return;
  end if;
  execute 'create index if not exists idx_rrhh_asistencias_diarias_obra_fecha on public.rrhh_asistencias_diarias (obra_id, fecha)';
  execute 'create index if not exists idx_rrhh_asistencias_diarias_proyecto_fecha on public.rrhh_asistencias_diarias (proyecto_id, fecha)';
  execute 'create index if not exists idx_rrhh_asistencias_diarias_empleado_fecha on public.rrhh_asistencias_diarias (empleado_id, fecha)';
  execute $c$comment on table public.rrhh_asistencias_diarias is
    'Asistencia diaria canónica RRHH/nómina. Único (empleado, sitio=obra|proyecto, fecha). No mezclar con jornales (costo) ni con rrhh_accesos_obra (eventos).'$c$;
  execute $c$comment on column public.rrhh_asistencias_diarias.estado is
    'presente | ausente | permiso | reposo | falta_injustificada'$c$;
  execute $c$comment on column public.rrhh_asistencias_diarias.sitio_id is
    'Generado: coalesce(obra_id, proyecto_id). Clave de upsert idempotente.'$c$;
end $$;

-- ── Helper: RRHH (equipo.gestionar) o capataz/residente de la obra ───────
do $$
begin
  if to_regprocedure('public.ci_tiene_permiso_en_entidad(text, uuid)') is null
     or to_regclass('public.ci_proyectos') is null then
    raise notice '427: sin ci_tiene_permiso_en_entidad; se omite helper de asistencia';
    return;
  end if;

  if to_regclass('public.ci_proyecto_nomina') is not null then
    execute $fn$
      create or replace function public.rrhh_puede_marcar_asistencia(p_proyecto_id uuid)
      returns boolean
      language sql
      stable
      security definer
      set search_path = public, pg_temp
      as $body$
        select
          coalesce(p_proyecto_id is not null, false)
          and (
            public.ci_tiene_permiso_en_entidad(
              'equipo.gestionar',
              (select pr.entidad_id from public.ci_proyectos pr where pr.id = p_proyecto_id)
            )
            or exists (
              select 1
              from public.ci_proyecto_nomina n
              join auth.users u on lower(coalesce(u.email, '')) = lower(coalesce(n.email, ''))
              where n.proyecto_id = p_proyecto_id
                and coalesce(n.activo, true)
                and u.id = auth.uid()
                and n.rol in (
                  'ingeniero_residente', 'supervisor', 'maestro_obra',
                  'coordinador', 'admin', 'administrador'
                )
            )
          );
      $body$
    $fn$;
  else
    execute $fn$
      create or replace function public.rrhh_puede_marcar_asistencia(p_proyecto_id uuid)
      returns boolean
      language sql
      stable
      security definer
      set search_path = public, pg_temp
      as $body$
        select
          coalesce(p_proyecto_id is not null, false)
          and public.ci_tiene_permiso_en_entidad(
            'equipo.gestionar',
            (select pr.entidad_id from public.ci_proyectos pr where pr.id = p_proyecto_id)
          );
      $body$
    $fn$;
  end if;

  execute 'revoke execute on function public.rrhh_puede_marcar_asistencia(uuid) from public, anon';
  execute 'grant execute on function public.rrhh_puede_marcar_asistencia(uuid) to authenticated, service_role';
  execute $c$comment on function public.rrhh_puede_marcar_asistencia(uuid) is
    'RRHH (equipo.gestionar en la entidad) o supervisor/residente/maestro asignado en ci_proyecto_nomina.'$c$;
end $$;

-- ── RLS asistencia + accesos ─────────────────────────────────────────────
do $$
declare
  p record;
begin
  if to_regclass('public.rrhh_asistencias_diarias') is not null then
    execute 'alter table public.rrhh_asistencias_diarias enable row level security';
    execute 'revoke all on public.rrhh_asistencias_diarias from anon';
    execute 'revoke all on public.rrhh_asistencias_diarias from public';
    execute 'grant select, insert, update, delete on public.rrhh_asistencias_diarias to authenticated, service_role';

    for p in
      select policyname from pg_policies
      where schemaname = 'public' and tablename = 'rrhh_asistencias_diarias'
    loop
      execute format('drop policy if exists %I on public.rrhh_asistencias_diarias', p.policyname);
    end loop;

    if to_regprocedure('public.rrhh_puede_marcar_asistencia(uuid)') is not null then
      execute $p$
        create policy rrhh_asistencias_diarias_all
          on public.rrhh_asistencias_diarias
          for all to authenticated
          using (public.rrhh_puede_marcar_asistencia(proyecto_id))
          with check (public.rrhh_puede_marcar_asistencia(proyecto_id))
      $p$;
    end if;
  end if;

  if to_regclass('public.rrhh_accesos_obra') is not null then
    execute 'alter table public.rrhh_accesos_obra enable row level security';
    execute 'revoke all on public.rrhh_accesos_obra from anon';
    execute 'revoke all on public.rrhh_accesos_obra from public';
    execute 'grant select, insert, update, delete on public.rrhh_accesos_obra to authenticated, service_role';

    for p in
      select policyname from pg_policies
      where schemaname = 'public' and tablename = 'rrhh_accesos_obra'
    loop
      execute format('drop policy if exists %I on public.rrhh_accesos_obra', p.policyname);
    end loop;

    if to_regprocedure('public.ci_tiene_permiso_en_entidad(text, uuid)') is not null
       and to_regclass('public.ci_proyectos') is not null then
      execute $p$
        create policy rrhh_accesos_obra_all
          on public.rrhh_accesos_obra
          for all to authenticated
          using (
            public.ci_tiene_permiso_en_entidad(
              'equipo.gestionar',
              (select pr.entidad_id from public.ci_proyectos pr where pr.id = proyecto_id)
            )
            or public.rrhh_puede_marcar_asistencia(proyecto_id)
          )
          with check (
            public.ci_tiene_permiso_en_entidad(
              'equipo.gestionar',
              (select pr.entidad_id from public.ci_proyectos pr where pr.id = proyecto_id)
            )
            or public.rrhh_puede_marcar_asistencia(proyecto_id)
          )
      $p$;
    end if;
  end if;
end $$;

-- Trigger updated_at
create or replace function public.rrhh_asistencias_diarias_set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  if new.estado = 'presente' then
    new.status_asistencia := case
      when coalesce(new.horas_extra, 0) > 0 then 'sobretiempo'
      else 'completo'
    end;
  elsif new.estado = 'permiso' then
    new.status_asistencia := 'medio_turno';
  elsif new.estado in ('ausente', 'reposo', 'falta_injustificada') then
    new.status_asistencia := 'falta';
  end if;
  return new;
end;
$$;

do $$
begin
  if to_regclass('public.rrhh_asistencias_diarias') is null then
    return;
  end if;
  execute 'drop trigger if exists tr_rrhh_asistencias_diarias_updated on public.rrhh_asistencias_diarias';
  execute $t$
    create trigger tr_rrhh_asistencias_diarias_updated
      before insert or update on public.rrhh_asistencias_diarias
      for each row execute function public.rrhh_asistencias_diarias_set_updated_at()
  $t$;
end $$;

revoke execute on function public.rrhh_asistencias_diarias_set_updated_at() from public, anon, authenticated;
grant execute on function public.rrhh_asistencias_diarias_set_updated_at() to service_role;

notify pgrst, 'reload schema';
