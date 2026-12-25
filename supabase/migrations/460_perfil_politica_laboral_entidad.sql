-- 460: perfil laboral y política laboral por entidad empleadora.
-- Idempotente: solo agrega columnas/tablas si faltan. No modifica datos existentes.
-- Todos los campos nuevos son opcionales: si están vacíos, la nómina usa los valores actuales.

-- ── Perfil laboral (datos del patrono que usa la nómina) ──
do $$
begin
  if to_regclass('public.rrhh_nomina_parametros_entidad') is null then
    raise notice '460: rrhh_nomina_parametros_entidad no existe (migración 433); se omiten columnas del perfil laboral';
    return;
  end if;

  execute 'alter table public.rrhh_nomina_parametros_entidad add column if not exists ivss_clase_riesgo text';
  execute 'alter table public.rrhh_nomina_parametros_entidad add column if not exists persona_juridica_privada boolean';
  execute 'alter table public.rrhh_nomina_parametros_entidad add column if not exists registro_mintra text';
  execute 'alter table public.rrhh_nomina_parametros_entidad add column if not exists registro_ivss_patrono text';
  execute 'alter table public.rrhh_nomina_parametros_entidad add column if not exists cuenta_faov text';
  execute 'alter table public.rrhh_nomina_parametros_entidad add column if not exists numero_aportante_inces text';
  execute 'alter table public.rrhh_nomina_parametros_entidad add column if not exists inces_aplica_override boolean';

  if not exists (
    select 1 from pg_constraint
    where conname = 'rrhh_nomina_parametros_entidad_ivss_clase_chk'
      and conrelid = 'public.rrhh_nomina_parametros_entidad'::regclass
  ) then
    execute $c$alter table public.rrhh_nomina_parametros_entidad
      add constraint rrhh_nomina_parametros_entidad_ivss_clase_chk
      check (ivss_clase_riesgo is null or ivss_clase_riesgo in ('minima', 'media', 'maxima'))$c$;
  end if;

  execute $c$comment on column public.rrhh_nomina_parametros_entidad.ivss_clase_riesgo is
    'Perfil laboral: clase de riesgo IVSS del patrono. minima = 9 %, media = 10 %, maxima = 11 %. Nulo = tasa IVSS patronal de ci_config_nomina_legal (11 %, riesgo máximo).'$c$;
  execute $c$comment on column public.rrhh_nomina_parametros_entidad.persona_juridica_privada is
    'Perfil laboral: ¿es persona jurídica privada? Nulo = se asume privada (comportamiento actual). false = no se causa INCES patronal.'$c$;
  execute $c$comment on column public.rrhh_nomina_parametros_entidad.registro_mintra is
    'Perfil laboral: registro del Ministerio del Trabajo. No se verifica contra el ente.'$c$;
  execute $c$comment on column public.rrhh_nomina_parametros_entidad.registro_ivss_patrono is
    'Perfil laboral: registro IVSS del patrono. No se verifica contra el ente.'$c$;
  execute $c$comment on column public.rrhh_nomina_parametros_entidad.cuenta_faov is
    'Perfil laboral: cuenta FAOV (BANAVIH). No se verifica contra el ente.'$c$;
  execute $c$comment on column public.rrhh_nomina_parametros_entidad.numero_aportante_inces is
    'Perfil laboral: número de aportante INCES. No se verifica contra el ente.'$c$;
  execute $c$comment on column public.rrhh_nomina_parametros_entidad.inces_aplica_override is
    'Perfil laboral: INCES patronal. Nulo = automático (persona jurídica privada y umbral de trabajadores). true = aplica si se cumple el umbral. false = no aplica.'$c$;
end $$;

-- ── Política laboral por entidad, con vigencias ──
create table if not exists public.rrhh_politica_laboral_entidad (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.ci_entidades (id) on delete cascade,
  vigente_desde date not null,
  -- Días (nulos = valores actuales de ci_config_nomina_legal)
  dias_utilidades numeric(6,2) check (dias_utilidades is null or (dias_utilidades >= 0 and dias_utilidades <= 120)),
  dias_utilidades_convencion numeric(6,2) check (dias_utilidades_convencion is null or (dias_utilidades_convencion >= 0 and dias_utilidades_convencion <= 365)),
  vacaciones_dias_base numeric(6,2) check (vacaciones_dias_base is null or (vacaciones_dias_base >= 0 and vacaciones_dias_base <= 365)),
  vacaciones_tope_dias numeric(6,2) check (vacaciones_tope_dias is null or (vacaciones_tope_dias >= 0 and vacaciones_tope_dias <= 365)),
  bono_vacacional_dias_base numeric(6,2) check (bono_vacacional_dias_base is null or (bono_vacacional_dias_base >= 0 and bono_vacacional_dias_base <= 365)),
  bono_vacacional_tope_dias numeric(6,2) check (bono_vacacional_tope_dias is null or (bono_vacacional_tope_dias >= 0 and bono_vacacional_tope_dias <= 365)),
  vehiculo_prestaciones text check (
    vehiculo_prestaciones is null
    or vehiculo_prestaciones in ('contabilidad_empleador', 'fideicomiso', 'fondo_prestaciones')
  ),
  -- Criterios configurables
  cestaticket_oficina_usd numeric(12,2) check (cestaticket_oficina_usd is null or cestaticket_oficina_usd >= 0),
  cestaticket_obrero_mensual_ves numeric(14,2) check (cestaticket_obrero_mensual_ves is null or cestaticket_obrero_mensual_ves >= 0),
  reposo_primeros_dias_sin_pago integer check (reposo_primeros_dias_sin_pago is null or (reposo_primeros_dias_sin_pago >= 0 and reposo_primeros_dias_sin_pago <= 31)),
  base_utilidades text check (base_utilidades is null or base_utilidades in ('promedio_salario_normal_anual', 'ultimo_salario_normal')),
  hora_extra_nocturna_multiplicada boolean,
  pensiones_piso_usd numeric(12,2) check (pensiones_piso_usd is null or pensiones_piso_usd >= 0),
  -- 14: cómo se lleva a cada período el piso y la base mensual del aporte de pensiones.
  pensiones_prorrateo text check (pensiones_prorrateo is null or pensiones_prorrateo in ('semanas_lunes', 'mensual_completo')),
  -- 14: base del aporte de pensiones.
  pensiones_base text check (pensiones_base is null or pensiones_base in ('salario_mas_bonos', 'salario_normal')),
  -- 15: base del INCES patronal.
  inces_base text check (inces_base is null or inces_base in ('salario_normal', 'salario_integral')),
  -- Criterios adicionales (numerados) con su base legal: [{ "numero": 2, "titulo": "...", "valor": "...", "base_legal": "..." }]
  criterios_extra jsonb not null default '[]'::jsonb,
  notas text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (entidad_id, vigente_desde)
);

create index if not exists rrhh_politica_laboral_entidad_vigencia_idx
  on public.rrhh_politica_laboral_entidad (entidad_id, vigente_desde desc);

comment on table public.rrhh_politica_laboral_entidad is
  'Política laboral por entidad empleadora, versionada por vigencia. La nómina y las liquidaciones usan la vigencia con vigente_desde <= fecha del cálculo; los campos nulos conservan los valores actuales.';
comment on column public.rrhh_politica_laboral_entidad.dias_utilidades is
  'Días de utilidades LOTTT (oficina / régimen ley). Nulo = utilidades_dias_anuales de la config (30).';
comment on column public.rrhh_politica_laboral_entidad.dias_utilidades_convencion is
  'Días de utilidades de la convención (obreros). Nulo = cct_utilidades_dias_anuales (100).';
comment on column public.rrhh_politica_laboral_entidad.vacaciones_tope_dias is
  'Tope total de días de vacaciones (base + adicionales). Nulo = base + vacaciones_dias_adicionales_max (15 + 15 = 30).';
comment on column public.rrhh_politica_laboral_entidad.cestaticket_obrero_mensual_ves is
  'Cestaticket mensual del obrero en Bs. Nulo = Bs. 135.188,00 homologados (Auto 2026-021).';
comment on column public.rrhh_politica_laboral_entidad.pensiones_piso_usd is
  'Piso por trabajador de la base de la contribución de pensiones, en USD. Nulo = ingreso_minimo_integral_usd (240).';

alter table public.rrhh_politica_laboral_entidad enable row level security;
revoke all on public.rrhh_politica_laboral_entidad from anon, public;
grant select, insert, update, delete on public.rrhh_politica_laboral_entidad to authenticated, service_role;
drop policy if exists rrhh_politica_laboral_entidad_auth on public.rrhh_politica_laboral_entidad;
create policy rrhh_politica_laboral_entidad_auth
  on public.rrhh_politica_laboral_entidad
  for all to authenticated
  using (true)
  with check (true);
