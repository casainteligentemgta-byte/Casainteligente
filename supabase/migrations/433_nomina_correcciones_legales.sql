-- 433: correcciones legales de nómina (topes semanales, RPE, FAOV integral, pensiones, cestaticket oficina, INCES por entidad, LOPCYMAT)
-- Idempotente: solo agrega columnas/tablas si faltan. No modifica datos existentes ni las políticas RLS de ci_config_nomina_legal.

do $$
begin
  if to_regclass('public.ci_config_nomina_legal') is null then
    raise notice '433: ci_config_nomina_legal no existe; se omiten columnas nuevas';
    return;
  end if;

  execute 'alter table public.ci_config_nomina_legal add column if not exists rpe_tope_salarios_minimos numeric(8,2) not null default 10';
  execute 'alter table public.ci_config_nomina_legal add column if not exists semanas_por_anio_tope numeric(6,2) not null default 52';
  execute 'alter table public.ci_config_nomina_legal add column if not exists faov_base_integral boolean not null default true';
  execute 'alter table public.ci_config_nomina_legal add column if not exists pensiones_patronal numeric(8,4) not null default 0.09';
  execute 'alter table public.ci_config_nomina_legal add column if not exists pensiones_aplica boolean not null default true';
  execute 'alter table public.ci_config_nomina_legal add column if not exists ingreso_minimo_integral_usd numeric(12,2) not null default 240';
  execute 'alter table public.ci_config_nomina_legal add column if not exists cestaticket_oficina_mensual_usd numeric(12,2) not null default 40';
  execute 'alter table public.ci_config_nomina_legal add column if not exists oficina_garantiza_ingreso_minimo boolean not null default true';
  execute 'alter table public.ci_config_nomina_legal add column if not exists inces_min_trabajadores integer not null default 5';
  -- LOPCYMAT: construcción de edificios (CIIU 41001/41002), clase IV, grado promedio 93 × 5,375 / 10.000
  -- (Resolución INPSASEL 689, Gaceta Oficial Extraordinario N° 6.789 del 29/12/2023).
  execute 'alter table public.ci_config_nomina_legal add column if not exists lopcymat_patronal numeric(10,7) not null default 0.0499875';

  execute $c$comment on column public.ci_config_nomina_legal.rpe_tope_salarios_minimos is
    'Tope de la base del RPE / paro forzoso en salarios mínimos mensuales (10). Tope semanal = SM × 10 × 12 ÷ 52 × semanas (lunes) del período.'$c$;
  execute $c$comment on column public.ci_config_nomina_legal.semanas_por_anio_tope is
    'Semanas del año para llevar los topes mensuales a la semana: tope mensual × 12 ÷ 52 × semanas (lunes) del período. Sustituye al legado semanas_por_mes_tope (÷ 4).'$c$;
  execute $c$comment on column public.ci_config_nomina_legal.faov_base_integral is
    'FAOV sobre salario integral (salario normal + alícuotas de utilidades y bono vacacional: LOTTT 30 + 15 días para oficina; convención 100 + 63 días para obreros).'$c$;
  execute $c$comment on column public.ci_config_nomina_legal.pensiones_patronal is
    'Contribución especial para la protección de las pensiones de seguridad social, patronal (Ley GO 6.806 de 2024 y Decreto 4.952).'$c$;
  execute $c$comment on column public.ci_config_nomina_legal.ingreso_minimo_integral_usd is
    'Ingreso mínimo integral mensual de referencia (USD). Mínimo de la base de la contribución de pensiones por trabajador y garantía del personal de oficina.'$c$;
  execute $c$comment on column public.ci_config_nomina_legal.cestaticket_oficina_mensual_usd is
    'Cestaticket mensual del personal de oficina en USD, pagado en Bs. a la tasa BCV.'$c$;
  execute $c$comment on column public.ci_config_nomina_legal.oficina_garantiza_ingreso_minimo is
    'Si es true, al personal de oficina se le completa con un complemento no salarial hasta el ingreso mínimo integral.'$c$;
  execute $c$comment on column public.ci_config_nomina_legal.inces_min_trabajadores is
    'Número mínimo de trabajadores de la entidad empleadora desde el cual se causa el INCES patronal (Ley INCES: 5).'$c$;
  execute $c$comment on column public.ci_config_nomina_legal.lopcymat_patronal is
    'Cotización LOPCYMAT patronal por defecto (fracción del salario). Default 0,0499875 = clase IV grado promedio 93 × 5,375/10.000 (construcción, Res. INPSASEL 689, GO Ext. 6.789 del 29/12/2023). Cada entidad puede tener su propia tasa.'$c$;
end $$;

-- Parámetros de nómina por entidad empleadora (tasa LOPCYMAT propia y número de trabajadores declarado).
create table if not exists public.rrhh_nomina_parametros_entidad (
  entidad_id uuid primary key references public.ci_entidades (id) on delete cascade,
  lopcymat_tasa numeric(10,7) check (lopcymat_tasa is null or (lopcymat_tasa >= 0 and lopcymat_tasa <= 0.10)),
  trabajadores_declarados integer check (trabajadores_declarados is null or trabajadores_declarados >= 0),
  notas text,
  updated_at timestamptz not null default now()
);

comment on table public.rrhh_nomina_parametros_entidad is
  'Nómina: parámetros por entidad empleadora. lopcymat_tasa nula = usa lopcymat_patronal de ci_config_nomina_legal. trabajadores_declarados nulo = se cuenta desde el sistema (para activar INCES).';

alter table public.rrhh_nomina_parametros_entidad enable row level security;
revoke all on public.rrhh_nomina_parametros_entidad from anon, public;
grant select, insert, update, delete on public.rrhh_nomina_parametros_entidad to authenticated, service_role;
drop policy if exists rrhh_nomina_parametros_entidad_auth on public.rrhh_nomina_parametros_entidad;
create policy rrhh_nomina_parametros_entidad_auth
  on public.rrhh_nomina_parametros_entidad
  for all to authenticated
  using (true)
  with check (true);
