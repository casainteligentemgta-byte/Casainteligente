-- 428 · Nómina Etapas 3+4: recargos/deducciones legales + recibos de pago firmados
--
-- 1) Porcentajes legales versionados (ci_config_nomina_legal) + espejo JSON en
--    ci_config_nomina GLOBAL.parametros_legales (vigencia 2026-01-01).
-- 2) Ciclo de periodo: borrador | abierto (legado) | calculado | aprobado | pagado.
--    Tasa BCV y fecha se congelan al aprobar.
-- 3) Recibos por trabajador (token 21 días, firma, observación).
-- 4) Bucket privado nomina-recibos (URLs firmadas; el obrero firma vía API + token).
--
-- Idempotente. Defensivo en Preview vacío.
-- NO APLICAR en producción desde este PR: solo el archivo.
-- Riesgo al aplicar: el check de estado de ci_nomina_obra_periodos se recrea;
-- filas 'abierto' se conservan. Recibos nuevos no existen hasta generarlos.

-- ── Config legal ──────────────────────────────────────────────────────────
do $$
begin
  if to_regclass('public.ci_config_nomina_legal') is null then
    execute $t$
      create table public.ci_config_nomina_legal (
        id uuid primary key default gen_random_uuid(),
        vigencia_desde date not null,
        recargo_hora_extra_lott numeric(8, 4) not null default 0.50,
        recargo_hora_extra_convenio numeric(8, 4) not null default 0.50,
        recargo_nocturno_lott numeric(8, 4) not null default 0.30,
        recargo_nocturno_convenio numeric(8, 4) not null default 0.30,
        recargo_feriado_lott numeric(8, 4) not null default 0.50,
        recargo_feriado_convenio numeric(8, 4) not null default 0.50,
        recargo_descanso_trabajado_lott numeric(8, 4) not null default 0.50,
        recargo_descanso_trabajado_convenio numeric(8, 4) not null default 0.50,
        horas_jornada_diaria numeric(6, 2) not null default 8,
        ivss_trabajador numeric(8, 4) not null default 0.04,
        rpe_trabajador numeric(8, 4) not null default 0.005,
        faov_trabajador numeric(8, 4) not null default 0.01,
        ivss_tope_salarios_minimos numeric(8, 2) not null default 5,
        salario_minimo_mensual_ves numeric(16, 2) not null default 130,
        semanas_por_mes_tope numeric(6, 2) not null default 4,
        faov_aplica_tope_ivss boolean not null default false,
        ivss_patronal numeric(8, 4) not null default 0.11,
        rpe_patronal numeric(8, 4) not null default 0.02,
        faov_patronal numeric(8, 4) not null default 0.02,
        inces_patronal numeric(8, 4) not null default 0.02,
        inces_utilidades_trabajador numeric(8, 4) not null default 0.005,
        notas text,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        unique (vigencia_desde)
      )
    $t$;
  end if;
end $$;

comment on table public.ci_config_nomina_legal is
  'Porcentajes LOTTT/CCT/parafiscales con vigencia. Cambiar aquí, no en código. 2026 default.';

insert into public.ci_config_nomina_legal (
  vigencia_desde,
  recargo_hora_extra_lott, recargo_hora_extra_convenio,
  recargo_nocturno_lott, recargo_nocturno_convenio,
  recargo_feriado_lott, recargo_feriado_convenio,
  recargo_descanso_trabajado_lott, recargo_descanso_trabajado_convenio,
  horas_jornada_diaria,
  ivss_trabajador, rpe_trabajador, faov_trabajador,
  ivss_tope_salarios_minimos, salario_minimo_mensual_ves, semanas_por_mes_tope,
  faov_aplica_tope_ivss,
  ivss_patronal, rpe_patronal, faov_patronal, inces_patronal,
  inces_utilidades_trabajador,
  notas
)
select
  '2026-01-01'::date,
  0.50, 0.50,
  0.30, 0.30,
  0.50, 0.50,
  0.50, 0.50,
  8,
  0.04, 0.005, 0.01,
  5, 130, 4,
  false,
  0.11, 0.02, 0.02, 0.02,
  0.005,
  'Defaults 2026: LOTTT 117/118/120; SSO 4% + tope 5 SM; RPE 0.5/2%; FAOV 1/2%; IVSS patronal 11% construcción; INCES 2% patronal y 0.5% utilidades (config). SM oficial 130 Bs: actualizar si hay Gaceta.'
where to_regclass('public.ci_config_nomina_legal') is not null
  and not exists (
    select 1 from public.ci_config_nomina_legal c where c.vigencia_desde = '2026-01-01'::date
  );

do $$
begin
  if to_regclass('public.ci_config_nomina') is null then
    raise notice '428: ci_config_nomina no existe; se omite espejo GLOBAL';
    return;
  end if;
  execute 'alter table public.ci_config_nomina add column if not exists parametros_legales jsonb';
  execute $c$
    comment on column public.ci_config_nomina.parametros_legales is
      'Espejo JSON de ci_config_nomina_legal en la fila GLOBAL. Fuente de verdad versionada: ci_config_nomina_legal.'
  $c$;
  if exists (
    select 1 from public.ci_config_nomina where upper(trim(cargo_codigo)) = 'GLOBAL'
  ) then
    update public.ci_config_nomina
    set parametros_legales = coalesce(parametros_legales, jsonb_build_object(
      'vigencia_desde', '2026-01-01',
      'ivss_trabajador', 0.04,
      'rpe_trabajador', 0.005,
      'faov_trabajador', 0.01,
      'ivss_patronal', 0.11,
      'rpe_patronal', 0.02,
      'faov_patronal', 0.02,
      'inces_patronal', 0.02,
      'inces_utilidades_trabajador', 0.005,
      'ivss_tope_salarios_minimos', 5,
      'salario_minimo_mensual_ves', 130,
      'recargo_hora_extra_lott', 0.50,
      'recargo_hora_extra_convenio', 0.50,
      'recargo_nocturno_lott', 0.30,
      'recargo_nocturno_convenio', 0.30,
      'recargo_feriado_lott', 0.50,
      'recargo_feriado_convenio', 0.50
    ))
    where upper(trim(cargo_codigo)) = 'GLOBAL'
      and parametros_legales is null;
  end if;
end $$;

create or replace function public.actualizar_updated_at_ci_config_nomina_legal()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
begin
  if to_regclass('public.ci_config_nomina_legal') is null then
    return;
  end if;
  execute 'drop trigger if exists tr_ci_config_nomina_legal_updated on public.ci_config_nomina_legal';
  execute $t$
    create trigger tr_ci_config_nomina_legal_updated
      before update on public.ci_config_nomina_legal
      for each row execute function public.actualizar_updated_at_ci_config_nomina_legal()
  $t$;
end $$;

revoke execute on function public.actualizar_updated_at_ci_config_nomina_legal() from public, anon, authenticated;

-- ── Periodos / ítems ──────────────────────────────────────────────────────
do $$
declare
  cname text;
begin
  if to_regclass('public.ci_nomina_obra_periodos') is null then
    raise notice '428: ci_nomina_obra_periodos no existe; se omite extensión de periodo';
    return;
  end if;

  execute 'alter table public.ci_nomina_obra_periodos add column if not exists tasa_bcv_fecha date';
  execute 'alter table public.ci_nomina_obra_periodos add column if not exists tasa_congelada boolean not null default false';
  execute 'alter table public.ci_nomina_obra_periodos add column if not exists aprobado_por uuid';
  execute 'alter table public.ci_nomina_obra_periodos add column if not exists aprobado_at timestamptz';
  execute 'alter table public.ci_nomina_obra_periodos add column if not exists config_legal_snapshot jsonb not null default ''{}''::jsonb';
  execute 'alter table public.ci_nomina_obra_periodos add column if not exists forma_pago text not null default ''transferencia_bs''';

  for cname in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'ci_nomina_obra_periodos'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%estado%'
  loop
    execute format('alter table public.ci_nomina_obra_periodos drop constraint if exists %I', cname);
  end loop;

  begin
    execute $c$
      alter table public.ci_nomina_obra_periodos
        add constraint ci_nomina_obra_periodos_estado_check
        check (estado in ('borrador', 'abierto', 'calculado', 'aprobado', 'pagado'))
    $c$;
  exception
    when duplicate_object then null;
  end;

  execute $c$
    comment on column public.ci_nomina_obra_periodos.estado is
      'borrador (legado: abierto) → calculado → aprobado (congela montos y tasa) → pagado.'
  $c$;
end $$;

do $$
begin
  if to_regclass('public.ci_nomina_obra_items') is null then
    return;
  end if;
  execute 'alter table public.ci_nomina_obra_items add column if not exists horas_extra numeric(8, 2) not null default 0';
  execute 'alter table public.ci_nomina_obra_items add column if not exists horas_nocturnas numeric(8, 2) not null default 0';
  execute 'alter table public.ci_nomina_obra_items add column if not exists dias_feriado_trabajados smallint not null default 0';
  execute 'alter table public.ci_nomina_obra_items add column if not exists dias_descanso_trabajado smallint not null default 0';
  execute 'alter table public.ci_nomina_obra_items add column if not exists bruto_usd numeric(12, 4) not null default 0';
  execute 'alter table public.ci_nomina_obra_items add column if not exists bruto_ves numeric(16, 2) not null default 0';
  execute 'alter table public.ci_nomina_obra_items add column if not exists neto_usd numeric(12, 4) not null default 0';
  execute 'alter table public.ci_nomina_obra_items add column if not exists neto_ves numeric(16, 2) not null default 0';
end $$;

-- ── Recibos ───────────────────────────────────────────────────────────────
do $$
begin
  if to_regclass('public.ci_nomina_obra_periodos') is null
     or to_regclass('public.ci_empleados') is null then
    raise notice '428: faltan periodos o empleados; se omite ci_nomina_obra_recibos';
    return;
  end if;

  if to_regclass('public.ci_nomina_obra_recibos') is null then
    execute $t$
      create table public.ci_nomina_obra_recibos (
        id uuid primary key default gen_random_uuid(),
        periodo_id uuid not null references public.ci_nomina_obra_periodos (id) on delete cascade,
        item_id uuid references public.ci_nomina_obra_items (id) on delete set null,
        empleado_id uuid not null references public.ci_empleados (id) on delete cascade,
        estado text not null default 'generado'
          check (estado in ('generado', 'enviado', 'visto', 'firmado', 'observado')),
        token text not null unique,
        token_expires_at timestamptz not null,
        snapshot jsonb not null default '{}'::jsonb,
        neto_usd numeric(12, 4) not null default 0,
        neto_ves numeric(16, 2) not null default 0,
        pdf_path text,
        pdf_firmado_path text,
        firma_png_path text,
        firma_at timestamptz,
        firma_ip text,
        firma_user_agent text,
        cedula_confirmacion text,
        consentimiento_at timestamptz,
        observacion_nota text,
        observado_at timestamptz,
        enviado_at timestamptz,
        visto_at timestamptz,
        email_enviado_at timestamptz,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        unique (periodo_id, empleado_id)
      )
    $t$;
  end if;
end $$;

do $$
begin
  if to_regclass('public.ci_nomina_obra_recibos') is null then
    return;
  end if;
  execute 'create index if not exists idx_ci_nomina_obra_recibos_periodo on public.ci_nomina_obra_recibos (periodo_id, estado)';
  execute 'create index if not exists idx_ci_nomina_obra_recibos_empleado on public.ci_nomina_obra_recibos (empleado_id, created_at desc)';
  execute 'create index if not exists idx_ci_nomina_obra_recibos_token on public.ci_nomina_obra_recibos (token)';
  execute $c$
    comment on table public.ci_nomina_obra_recibos is
      'Recibo de pago por trabajador y semana. Firma vía token (21 días); PDF en bucket privado nomina-recibos.'
  $c$;
end $$;

create or replace function public.actualizar_updated_at_ci_nomina_obra_recibos()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
begin
  if to_regclass('public.ci_nomina_obra_recibos') is null then
    return;
  end if;
  execute 'drop trigger if exists tr_ci_nomina_obra_recibos_updated on public.ci_nomina_obra_recibos';
  execute $t$
    create trigger tr_ci_nomina_obra_recibos_updated
      before update on public.ci_nomina_obra_recibos
      for each row execute function public.actualizar_updated_at_ci_nomina_obra_recibos()
  $t$;
end $$;

revoke execute on function public.actualizar_updated_at_ci_nomina_obra_recibos() from public, anon, authenticated;

-- ── RLS ──────────────────────────────────────────────────────────────────
do $$
declare
  p record;
begin
  if to_regprocedure('public.ci_tiene_permiso_en_entidad(text, uuid)') is null then
    raise notice '428: ci_tiene_permiso_en_entidad no existe; se omiten políticas nuevas';
  else
    if to_regclass('public.ci_config_nomina_legal') is not null then
      execute 'alter table public.ci_config_nomina_legal enable row level security';
      execute 'revoke all on public.ci_config_nomina_legal from anon';
      execute 'revoke all on public.ci_config_nomina_legal from public';
      execute 'grant select, insert, update, delete on public.ci_config_nomina_legal to authenticated, service_role';
      for p in
        select policyname from pg_policies
        where schemaname = 'public' and tablename = 'ci_config_nomina_legal'
      loop
        execute format('drop policy if exists %I on public.ci_config_nomina_legal', p.policyname);
      end loop;
      -- Tabla de tarifas (no PII). La UI/API exige equipo.gestionar.
      execute $p$
        create policy ci_config_nomina_legal_all_auth
          on public.ci_config_nomina_legal
          for all to authenticated
          using (true)
          with check (true)
      $p$;
    end if;

    if to_regclass('public.ci_nomina_obra_recibos') is not null
       and to_regclass('public.ci_nomina_obra_periodos') is not null
       and to_regclass('public.ci_proyectos') is not null then
      execute 'alter table public.ci_nomina_obra_recibos enable row level security';
      execute 'revoke all on public.ci_nomina_obra_recibos from anon';
      execute 'revoke all on public.ci_nomina_obra_recibos from public';
      execute 'grant select, insert, update, delete on public.ci_nomina_obra_recibos to authenticated, service_role';
      for p in
        select policyname from pg_policies
        where schemaname = 'public' and tablename = 'ci_nomina_obra_recibos'
      loop
        execute format('drop policy if exists %I on public.ci_nomina_obra_recibos', p.policyname);
      end loop;
      execute $p$
        create policy ci_nomina_obra_recibos_equipo
          on public.ci_nomina_obra_recibos
          for all to authenticated
          using (
            public.ci_tiene_permiso_en_entidad(
              'equipo.gestionar',
              (
                select pr.entidad_id
                from public.ci_nomina_obra_periodos pe
                join public.ci_proyectos pr on pr.id = pe.proyecto_id
                where pe.id = periodo_id
              )
            )
          )
          with check (
            public.ci_tiene_permiso_en_entidad(
              'equipo.gestionar',
              (
                select pr.entidad_id
                from public.ci_nomina_obra_periodos pe
                join public.ci_proyectos pr on pr.id = pe.proyecto_id
                where pe.id = periodo_id
              )
            )
          )
      $p$;
    end if;
  end if;
end $$;

-- ── Storage privado nomina-recibos ────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit)
values ('nomina-recibos', 'nomina-recibos', false, 10485760)
on conflict (id) do update set public = false;

do $$
declare
  p record;
begin
  if to_regclass('storage.objects') is null then
    return;
  end if;
  for p in
    select policyname from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and (
        policyname ilike '%nomina_recibos%'
        or policyname ilike '%nomina-recibos%'
      )
  loop
    execute format('drop policy if exists %I on storage.objects', p.policyname);
  end loop;

  -- Sin anon. RRHH autenticado lee/escribe; el obrero pasa por API (service_role).
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'nomina_recibos_select_auth_428'
  ) then
    execute $p$
      create policy nomina_recibos_select_auth_428 on storage.objects
        for select to authenticated
        using (bucket_id = 'nomina-recibos')
    $p$;
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'nomina_recibos_insert_auth_428'
  ) then
    execute $p$
      create policy nomina_recibos_insert_auth_428 on storage.objects
        for insert to authenticated
        with check (bucket_id = 'nomina-recibos')
    $p$;
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'nomina_recibos_update_auth_428'
  ) then
    execute $p$
      create policy nomina_recibos_update_auth_428 on storage.objects
        for update to authenticated
        using (bucket_id = 'nomina-recibos')
        with check (bucket_id = 'nomina-recibos')
    $p$;
  end if;
end $$;

notify pgrst, 'reload schema';
