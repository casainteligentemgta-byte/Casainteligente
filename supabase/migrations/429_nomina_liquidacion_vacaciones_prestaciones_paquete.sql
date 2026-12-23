-- 429 · Nómina Etapa 5: vacaciones, bono vacacional, utilidades, prestaciones
--      + «liquidación por paquete» (una semana de salario por cada mes trabajado).
--
-- 1) Parámetros legales de liquidación versionados en ci_config_nomina_legal
--    (vigencia_desde). Cambiar en BD, no en código.
-- 2) Modalidad por defecto de la empresa (solo respaldo): 'paquete' | 'convencion'
--    | 'ley'. La elección real es por trabajador (ficha del obrero).
--    El prorrateo del último mes incompleto está APAGADO por defecto y se
--    selecciona por trabajador o por liquidación.
-- 3) Ficha de liquidación por trabajador (override de modalidad, fechas, salario).
-- 4) Liquidaciones calculadas con detalle, USD y Bs (tasa BCV), y firma del
--    trabajador por enlace con token (21 días), igual que los recibos (428).
--    PDF y firma en el bucket PRIVADO nomina-recibos (carpeta liquidaciones/).
--
-- Idempotente. Defensivo en Preview vacío.
-- NO APLICAR a mano en producción: Supabase la aplica al fusionar en main.

-- ── 1) Parámetros legales ────────────────────────────────────────────────
do $$
begin
  if to_regclass('public.ci_config_nomina_legal') is null then
    raise notice '429: ci_config_nomina_legal no existe; se omiten parámetros de liquidación';
    return;
  end if;
  execute 'alter table public.ci_config_nomina_legal add column if not exists vacaciones_dias_base numeric(6,2) not null default 15';
  execute 'alter table public.ci_config_nomina_legal add column if not exists vacaciones_dias_adicionales_por_anio numeric(6,2) not null default 1';
  execute 'alter table public.ci_config_nomina_legal add column if not exists vacaciones_dias_adicionales_max numeric(6,2) not null default 15';
  execute 'alter table public.ci_config_nomina_legal add column if not exists bono_vacacional_dias_base numeric(6,2) not null default 15';
  execute 'alter table public.ci_config_nomina_legal add column if not exists bono_vacacional_dias_adicionales_por_anio numeric(6,2) not null default 1';
  execute 'alter table public.ci_config_nomina_legal add column if not exists bono_vacacional_dias_max numeric(6,2) not null default 30';
  execute 'alter table public.ci_config_nomina_legal add column if not exists utilidades_dias_anuales numeric(6,2) not null default 30';
  execute 'alter table public.ci_config_nomina_legal add column if not exists utilidades_dias_min numeric(6,2) not null default 30';
  execute 'alter table public.ci_config_nomina_legal add column if not exists utilidades_dias_max numeric(6,2) not null default 120';
  execute 'alter table public.ci_config_nomina_legal add column if not exists dias_anio_alicuota numeric(6,2) not null default 360';
  execute 'alter table public.ci_config_nomina_legal add column if not exists prestaciones_dias_por_trimestre numeric(6,2) not null default 15';
  execute 'alter table public.ci_config_nomina_legal add column if not exists prestaciones_dias_adicionales_por_anio numeric(6,2) not null default 2';
  execute 'alter table public.ci_config_nomina_legal add column if not exists prestaciones_dias_adicionales_max numeric(6,2) not null default 30';
  execute 'alter table public.ci_config_nomina_legal add column if not exists prestaciones_dias_por_mes_menos_3_meses numeric(6,2) not null default 5';
  execute 'alter table public.ci_config_nomina_legal add column if not exists prestaciones_dias_retroactivo_por_anio numeric(6,2) not null default 30';
  execute 'alter table public.ci_config_nomina_legal add column if not exists prestaciones_tasa_interes_anual numeric(8,4) not null default 0';
  execute 'alter table public.ci_config_nomina_legal add column if not exists prestaciones_anticipar_trimestre_iniciado boolean not null default true';
  execute 'alter table public.ci_config_nomina_legal add column if not exists paquete_dias_por_mes numeric(6,2) not null default 7';
  -- Convención Colectiva de la Industria de la Construcción (G.O. 6.752 Ext. 06-07-2023)
  execute 'alter table public.ci_config_nomina_legal add column if not exists cct_vacaciones_bono_dias_anuales numeric(6,2) not null default 80';
  execute 'alter table public.ci_config_nomina_legal add column if not exists cct_vacaciones_dias_disfrute numeric(6,2) not null default 17';
  execute 'alter table public.ci_config_nomina_legal add column if not exists cct_utilidades_dias_anuales numeric(6,2) not null default 100';
  execute 'alter table public.ci_config_nomina_legal add column if not exists cct_fraccion_dias_minimos numeric(6,2) not null default 14';
  execute 'alter table public.ci_config_nomina_legal add column if not exists cct_prestaciones_dias_por_mes numeric(6,2) not null default 6';
  execute 'alter table public.ci_config_nomina_legal add column if not exists cct_bono_vacacional_dias_alicuota numeric(6,2) not null default 63';
  execute $c$
    comment on column public.ci_config_nomina_legal.cct_vacaciones_bono_dias_anuales is
      'CCT Construcción cl. 47: 80 días de salario básico por año (vacaciones + bono vacacional).'
  $c$;
  execute $c$
    comment on column public.ci_config_nomina_legal.cct_bono_vacacional_dias_alicuota is
      'Días de bono vacacional para la alícuota del salario integral: 80 (cl. 47) − 17 días de disfrute = 63. Criterio a confirmar.'
  $c$;
  execute $c$
    comment on column public.ci_config_nomina_legal.prestaciones_tasa_interes_anual is
      'Tasa anual de intereses sobre prestaciones (fracción). 0 = sin configurar; cargar la tasa BCV vigente.'
  $c$;
  execute $c$
    comment on column public.ci_config_nomina_legal.paquete_dias_por_mes is
      'Liquidación por paquete: días de salario por cada mes completo trabajado (7 = una semana).'
  $c$;
end $$;

-- ── 2) Modalidad por empresa ─────────────────────────────────────────────
create table if not exists public.rrhh_liquidacion_modalidad_entidad (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid,
  nombre_empresa text not null,
  modalidad text not null default 'paquete' check (modalidad in ('ley', 'paquete', 'convencion')),
  prorrateo_ultimo_mes boolean not null default false,
  vigencia_desde date not null default '2026-01-01',
  notas text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  if to_regclass('public.ci_entidades') is not null
     and not exists (
       select 1 from pg_constraint
       where conname = 'rrhh_liquidacion_modalidad_entidad_entidad_fk'
     ) then
    begin
      execute 'alter table public.rrhh_liquidacion_modalidad_entidad
        add constraint rrhh_liquidacion_modalidad_entidad_entidad_fk
        foreign key (entidad_id) references public.ci_entidades (id) on delete set null';
    exception when others then
      raise notice '429: no se pudo crear FK a ci_entidades: %', sqlerrm;
    end;
  end if;
end $$;

create unique index if not exists uq_rrhh_liq_modalidad_entidad
  on public.rrhh_liquidacion_modalidad_entidad (entidad_id, vigencia_desde)
  where entidad_id is not null;
create unique index if not exists uq_rrhh_liq_modalidad_nombre
  on public.rrhh_liquidacion_modalidad_entidad (lower(nombre_empresa), vigencia_desde)
  where entidad_id is null;

comment on table public.rrhh_liquidacion_modalidad_entidad is
  'Modalidad de liquidación por empresa empleadora: ley (LOTTT) o paquete (1 semana por mes, todo incluido). prorrateo_ultimo_mes: el último mes incompleto se paga días/días del mes × una semana. entidad_id enlaza ci_entidades; si la empresa no existe aún, queda por nombre.';

-- Sin semilla por empresa: Luis (23-12-2026) indicó que el paquete aplica a todos
-- los obreros y que la modalidad se elige en la ficha del obrero. El prorrateo del
-- último mes incompleto queda apagado por defecto.

-- ── 3) Ficha de liquidación por trabajador ───────────────────────────────
do $$
begin
  if to_regclass('public.ci_empleados') is null then
    raise notice '429: ci_empleados no existe; se omite ficha de liquidación';
    return;
  end if;
  if to_regclass('public.rrhh_liquidacion_trabajador') is null then
    execute $t$
      create table public.rrhh_liquidacion_trabajador (
        empleado_id uuid primary key references public.ci_empleados (id) on delete cascade,
        entidad_id uuid,
        modalidad_override text check (modalidad_override is null or modalidad_override in ('ley', 'paquete', 'convencion')),
        prorrateo_override boolean,
        fecha_ingreso date,
        fecha_egreso date,
        salario_diario_usd numeric(12, 4),
        salario_normal_diario_usd numeric(12, 4),
        anticipos_usd numeric(12, 4) not null default 0,
        vacaciones_disfrutadas_dias numeric(8, 2) not null default 0,
        notas text,
        updated_by uuid,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )
    $t$;
  end if;
  execute $c$
    comment on table public.rrhh_liquidacion_trabajador is
      'Ficha de liquidación del trabajador: cómo va a cobrar (paquete o convención; ley para personal de oficina), prorrateo del último mes (apagado por defecto), fechas y salario.'
  $c$;
end $$;

-- ── 4) Liquidaciones ─────────────────────────────────────────────────────
do $$
begin
  if to_regclass('public.ci_empleados') is null then
    return;
  end if;
  if to_regclass('public.rrhh_liquidaciones') is null then
    execute $t$
      create table public.rrhh_liquidaciones (
        id uuid primary key default gen_random_uuid(),
        empleado_id uuid not null references public.ci_empleados (id) on delete cascade,
        entidad_id uuid,
        modalidad text not null check (modalidad in ('ley', 'paquete', 'convencion')),
        prorrateo_ultimo_mes boolean not null default false,
        origen_modalidad text,
        fecha_inicio date not null,
        fecha_fin date not null,
        salario_diario_usd numeric(12, 4) not null default 0,
        tasa_bcv numeric(16, 6) not null default 0,
        tasa_bcv_fecha date,
        total_usd numeric(14, 4) not null default 0,
        total_ves numeric(18, 2) not null default 0,
        detalle jsonb not null default '{}'::jsonb,
        entrada jsonb not null default '{}'::jsonb,
        estado text not null default 'calculada'
          check (estado in ('calculada', 'aprobada', 'pagada', 'anulada')),
        estado_firma text not null default 'generado'
          check (estado_firma in ('generado', 'enviado', 'visto', 'firmado', 'observado')),
        token text unique,
        token_expires_at timestamptz,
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
        visto_at timestamptz,
        aprobado_por uuid,
        aprobado_at timestamptz,
        pagado_at timestamptz,
        creado_por uuid,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )
    $t$;
  end if;
  execute 'create index if not exists idx_rrhh_liquidaciones_empleado on public.rrhh_liquidaciones (empleado_id, created_at desc)';
  execute $c$
    comment on table public.rrhh_liquidaciones is
      'Liquidación / paquete por trabajador con desglose (detalle jsonb), USD y Bs al BCV. Firma por token en /registro/liquidacion/<id>. PDF en bucket privado nomina-recibos.'
  $c$;
end $$;

-- updated_at
create or replace function public.rrhh_liquidacion_set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.rrhh_liquidacion_set_updated_at() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'rrhh_liquidacion_modalidad_entidad',
    'rrhh_liquidacion_trabajador',
    'rrhh_liquidaciones'
  ]
  loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format('drop trigger if exists tr_%I_updated on public.%I', t, t);
    execute format(
      'create trigger tr_%I_updated before update on public.%I for each row execute function public.rrhh_liquidacion_set_updated_at()',
      t, t
    );
  end loop;
end $$;

-- ── RLS ──────────────────────────────────────────────────────────────────
-- Acceso RRHH por servidor (service role) tras validar permiso equipo.gestionar.
-- Políticas: solo authenticated con equipo.gestionar en la entidad; anon sin acceso.
do $$
declare
  t text;
  p record;
  tiene_perm boolean := to_regprocedure('public.ci_tiene_permiso_en_entidad(text, uuid)') is not null;
begin
  foreach t in array array[
    'rrhh_liquidacion_modalidad_entidad',
    'rrhh_liquidacion_trabajador',
    'rrhh_liquidaciones'
  ]
  loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke all on public.%I from public', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
    for p in
      select policyname from pg_policies
      where schemaname = 'public' and tablename = t
    loop
      execute format('drop policy if exists %I on public.%I', p.policyname, t);
    end loop;
    if tiene_perm then
      if t = 'rrhh_liquidacion_modalidad_entidad' then
        -- Configuración sin datos personales: lectura para autenticados; escritura solo con permiso.
        execute $p$
          create policy rrhh_liq_modalidad_select_auth
            on public.rrhh_liquidacion_modalidad_entidad
            for select to authenticated using (true)
        $p$;
        execute $p$
          create policy rrhh_liq_modalidad_write_perm
            on public.rrhh_liquidacion_modalidad_entidad
            for all to authenticated
            using (entidad_id is not null and public.ci_tiene_permiso_en_entidad('equipo.gestionar', entidad_id))
            with check (entidad_id is not null and public.ci_tiene_permiso_en_entidad('equipo.gestionar', entidad_id))
        $p$;
      else
        execute format($p$
          create policy %I
            on public.%I
            for all to authenticated
            using (
              entidad_id is not null
              and public.ci_tiene_permiso_en_entidad('equipo.gestionar', entidad_id)
            )
            with check (
              entidad_id is not null
              and public.ci_tiene_permiso_en_entidad('equipo.gestionar', entidad_id)
            )
        $p$, t || '_equipo', t);
      end if;
    end if;
  end loop;
end $$;

-- Bucket privado de recibos (ya creado en 428); se asegura que siga privado.
update storage.buckets set public = false where id = 'nomina-recibos';

-- ── 5) Tasas de interés BCV sobre prestaciones sociales (por mes) ─────────
create table if not exists public.rrhh_tasas_interes_bcv (
  id uuid primary key default gen_random_uuid(),
  anio smallint not null check (anio between 1990 and 2200),
  mes smallint not null check (mes between 1 and 12),
  tasa_activa numeric(8, 4),
  tasa_promedio numeric(8, 4) not null check (tasa_promedio >= 0),
  fuente text,
  notas text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (anio, mes)
);

comment on table public.rrhh_tasas_interes_bcv is
  'Tasas BCV de intereses sobre prestaciones sociales por mes (art. 143 LOTTT: promedio entre la activa y la pasiva). tasa_promedio en % anual (p. ej. 24.5 = 24,5 %). Se cargan a mano desde RRHH → Liquidaciones → Configuración.';

drop trigger if exists tr_rrhh_tasas_interes_bcv_updated on public.rrhh_tasas_interes_bcv;
create trigger tr_rrhh_tasas_interes_bcv_updated
  before update on public.rrhh_tasas_interes_bcv
  for each row execute function public.rrhh_liquidacion_set_updated_at();

alter table public.rrhh_tasas_interes_bcv enable row level security;
revoke all on public.rrhh_tasas_interes_bcv from anon;
revoke all on public.rrhh_tasas_interes_bcv from public;
grant select, insert, update, delete on public.rrhh_tasas_interes_bcv to authenticated, service_role;
drop policy if exists rrhh_tasas_interes_bcv_select_auth on public.rrhh_tasas_interes_bcv;
create policy rrhh_tasas_interes_bcv_select_auth
  on public.rrhh_tasas_interes_bcv
  for select to authenticated using (true);

notify pgrst, 'reload schema';
