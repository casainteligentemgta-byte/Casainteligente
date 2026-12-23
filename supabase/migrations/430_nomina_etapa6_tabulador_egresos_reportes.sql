-- 430 · Nómina Etapa 6: salario del obrero por tabulador según el cargo,
--      egreso / liquidación final y soporte de reportes.
--
-- 1) rrhh_tabulador_niveles: salario básico DIARIO (Bs.) por nivel 1–9 del
--    tabulador «Oficios y Salarios» de la CCT Construcción, con vigencia_desde.
--    Semilla: homologación del 19/08/2026 (auto N° 2026-021) = mismos valores
--    que ya usa la nómina semanal en código (lib/nomina/tabuladorHomologado2026.ts).
--    El nivel sale del código del cargo (1.x … 9.x) en lib/constants/cargosObreros.ts.
-- 2) rrhh_liquidacion_trabajador: salario básico diario en Bs. pactado por
--    trabajador (override del tabulador) y moneda del override.
-- 3) rrhh_egresos: registro del egreso (fecha, motivo, notas) y estado.
-- 4) rrhh_liquidaciones: tipo 'beneficios' (Etapa 5) | 'final' (finiquito), enlace
--    al egreso y resumen del finiquito.
-- 5) ci_config_nomina_legal: indemnización art. 92 LOTTT en paquete (encendida por
--    defecto: equivale al paquete, el paquete se paga doble).
--
-- Idempotente. Defensivo en Preview vacío.
-- NO APLICAR a mano en producción: Supabase la aplica al fusionar en main.

-- ── 1) Tabulador por nivel y vigencia ─────────────────────────────────────
create table if not exists public.rrhh_tabulador_niveles (
  id uuid primary key default gen_random_uuid(),
  nivel smallint not null check (nivel between 1 and 9),
  salario_diario_ves numeric(14, 4) not null check (salario_diario_ves >= 0),
  vigencia_desde date not null,
  referencia text,
  notas text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (nivel, vigencia_desde)
);

comment on table public.rrhh_tabulador_niveles is
  'Tabulador de salarios de obreros: salario básico diario en Bs. por nivel salarial 1–9 (CCT Construcción) y vigencia. El cargo del obrero determina su nivel. Se edita en RRHH → Tabulador de obreros.';

insert into public.rrhh_tabulador_niveles (nivel, salario_diario_ves, vigencia_desde, referencia)
values
  (1, 2079.06, '2026-08-19', 'CCT Construcción — acuerdo de la Comisión de Avenimiento 17/08/2026, homologado por auto N° 2026-021 del 19/08/2026'),
  (2, 2256.84, '2026-08-19', 'CCT Construcción — acuerdo de la Comisión de Avenimiento 17/08/2026, homologado por auto N° 2026-021 del 19/08/2026'),
  (3, 2346.70, '2026-08-19', 'CCT Construcción — acuerdo de la Comisión de Avenimiento 17/08/2026, homologado por auto N° 2026-021 del 19/08/2026'),
  (4, 2525.62, '2026-08-19', 'CCT Construcción — acuerdo de la Comisión de Avenimiento 17/08/2026, homologado por auto N° 2026-021 del 19/08/2026'),
  (5, 2771.26, '2026-08-19', 'CCT Construcción — acuerdo de la Comisión de Avenimiento 17/08/2026, homologado por auto N° 2026-021 del 19/08/2026'),
  (6, 2792.24, '2026-08-19', 'CCT Construcción — acuerdo de la Comisión de Avenimiento 17/08/2026, homologado por auto N° 2026-021 del 19/08/2026'),
  (7, 2940.68, '2026-08-19', 'CCT Construcción — acuerdo de la Comisión de Avenimiento 17/08/2026, homologado por auto N° 2026-021 del 19/08/2026'),
  (8, 3237.72, '2026-08-19', 'CCT Construcción — acuerdo de la Comisión de Avenimiento 17/08/2026, homologado por auto N° 2026-021 del 19/08/2026'),
  (9, 3326.76, '2026-08-19', 'CCT Construcción — acuerdo de la Comisión de Avenimiento 17/08/2026, homologado por auto N° 2026-021 del 19/08/2026')
on conflict (nivel, vigencia_desde) do nothing;

-- ── 2) Override de salario por trabajador ─────────────────────────────────
do $$
begin
  if to_regclass('public.rrhh_liquidacion_trabajador') is null then
    raise notice '430: rrhh_liquidacion_trabajador no existe (falta 429); se omite override de salario';
    return;
  end if;
  execute 'alter table public.rrhh_liquidacion_trabajador add column if not exists salario_diario_tabulador_ves numeric(14, 4)';
  execute $c$
    comment on column public.rrhh_liquidacion_trabajador.salario_diario_tabulador_ves is
      'Override por trabajador del salario básico diario en Bs. Si es null, se usa el tabulador vigente según el nivel del cargo.'
  $c$;
end $$;

-- ── 3) Egresos ───────────────────────────────────────────────────────────
do $$
begin
  if to_regclass('public.ci_empleados') is null then
    raise notice '430: ci_empleados no existe; se omite rrhh_egresos';
    return;
  end if;
  if to_regclass('public.rrhh_egresos') is null then
    execute $t$
      create table public.rrhh_egresos (
        id uuid primary key default gen_random_uuid(),
        empleado_id uuid not null references public.ci_empleados (id) on delete cascade,
        entidad_id uuid,
        proyecto_id uuid,
        fecha_ingreso date,
        fecha_egreso date not null,
        motivo text not null check (motivo in (
          'renuncia', 'despido_justificado', 'despido_injustificado', 'fin_obra', 'mutuo_acuerdo'
        )),
        notas text,
        estatus_previo text,
        estado text not null default 'registrado'
          check (estado in ('registrado', 'liquidado', 'anulado')),
        liquidacion_id uuid,
        registrado_por uuid,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )
    $t$;
  end if;
  execute 'create index if not exists idx_rrhh_egresos_empleado on public.rrhh_egresos (empleado_id, fecha_egreso desc)';
  execute 'create index if not exists idx_rrhh_egresos_entidad on public.rrhh_egresos (entidad_id, fecha_egreso desc)';
  execute 'create unique index if not exists uq_rrhh_egresos_activo on public.rrhh_egresos (empleado_id) where estado <> ''anulado''';
  execute $c$
    comment on table public.rrhh_egresos is
      'Egreso del trabajador: fecha, motivo (renuncia, despido justificado o injustificado, fin de obra, mutuo acuerdo) y notas. Al registrarlo el trabajador pasa a estatus egresado; al anularlo vuelve a estatus_previo.'
  $c$;
end $$;

-- ── 4) Liquidación final dentro de rrhh_liquidaciones ─────────────────────
do $$
begin
  if to_regclass('public.rrhh_liquidaciones') is null then
    raise notice '430: rrhh_liquidaciones no existe (falta 429); se omite liquidación final';
    return;
  end if;
  execute 'alter table public.rrhh_liquidaciones add column if not exists tipo text not null default ''beneficios''';
  execute 'alter table public.rrhh_liquidaciones add column if not exists egreso_id uuid';
  execute 'alter table public.rrhh_liquidaciones add column if not exists proyecto_id uuid';
  execute 'alter table public.rrhh_liquidaciones add column if not exists motivo_egreso text';
  execute 'alter table public.rrhh_liquidaciones add column if not exists resumen_final jsonb';
  if not exists (
    select 1 from pg_constraint where conname = 'rrhh_liquidaciones_tipo_check'
  ) then
    execute $c$
      alter table public.rrhh_liquidaciones
        add constraint rrhh_liquidaciones_tipo_check check (tipo in ('beneficios', 'final'))
    $c$;
  end if;
  if to_regclass('public.rrhh_egresos') is not null and not exists (
    select 1 from pg_constraint where conname = 'rrhh_liquidaciones_egreso_fk'
  ) then
    execute 'alter table public.rrhh_liquidaciones add constraint rrhh_liquidaciones_egreso_fk foreign key (egreso_id) references public.rrhh_egresos (id) on delete set null';
  end if;
  if to_regclass('public.rrhh_egresos') is not null and not exists (
    select 1 from pg_constraint where conname = 'rrhh_egresos_liquidacion_fk'
  ) then
    execute 'alter table public.rrhh_egresos add constraint rrhh_egresos_liquidacion_fk foreign key (liquidacion_id) references public.rrhh_liquidaciones (id) on delete set null';
  end if;
  execute 'create index if not exists idx_rrhh_liquidaciones_tipo on public.rrhh_liquidaciones (tipo, estado, fecha_fin desc)';
  execute $c$
    comment on column public.rrhh_liquidaciones.tipo is
      'beneficios = liquidación de la Etapa 5 (vacaciones, utilidades, prestaciones o paquete); final = finiquito al egreso (salario pendiente + beneficios + indemnización − anticipos).'
  $c$;
end $$;

-- ── 5) Indemnización art. 92 en paquete ───────────────────────────────────
do $$
begin
  if to_regclass('public.ci_config_nomina_legal') is null then
    return;
  end if;
  execute 'alter table public.ci_config_nomina_legal add column if not exists indemnizacion_art92_en_paquete boolean not null default true';
  execute 'alter table public.ci_config_nomina_legal alter column indemnizacion_art92_en_paquete set default true';
  execute $c$
    comment on column public.ci_config_nomina_legal.indemnizacion_art92_en_paquete is
      'Si es true (por defecto), la liquidación final por paquete suma la indemnización del art. 92 LOTTT en despido injustificado, por un monto igual al paquete: el paquete se paga doble (Luis, 23-12-2026). En false se apaga.'
  $c$;
end $$;

-- updated_at
do $$
declare
  t text;
begin
  if to_regprocedure('public.rrhh_liquidacion_set_updated_at()') is null then
    return;
  end if;
  foreach t in array array['rrhh_tabulador_niveles', 'rrhh_egresos']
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
alter table public.rrhh_tabulador_niveles enable row level security;
revoke all on public.rrhh_tabulador_niveles from anon;
revoke all on public.rrhh_tabulador_niveles from public;
grant select, insert, update, delete on public.rrhh_tabulador_niveles to authenticated, service_role;
drop policy if exists rrhh_tabulador_niveles_select_auth on public.rrhh_tabulador_niveles;
create policy rrhh_tabulador_niveles_select_auth
  on public.rrhh_tabulador_niveles
  for select to authenticated using (true);

do $$
declare
  p record;
  tiene_perm boolean := to_regprocedure('public.ci_tiene_permiso_en_entidad(text, uuid)') is not null;
begin
  if to_regclass('public.rrhh_egresos') is null then
    return;
  end if;
  execute 'alter table public.rrhh_egresos enable row level security';
  execute 'revoke all on public.rrhh_egresos from anon';
  execute 'revoke all on public.rrhh_egresos from public';
  execute 'grant select, insert, update, delete on public.rrhh_egresos to authenticated, service_role';
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'rrhh_egresos'
  loop
    execute format('drop policy if exists %I on public.rrhh_egresos', p.policyname);
  end loop;
  if tiene_perm then
    execute $p$
      create policy rrhh_egresos_equipo
        on public.rrhh_egresos
        for all to authenticated
        using (
          entidad_id is not null
          and public.ci_tiene_permiso_en_entidad('equipo.gestionar', entidad_id)
        )
        with check (
          entidad_id is not null
          and public.ci_tiene_permiso_en_entidad('equipo.gestionar', entidad_id)
        )
    $p$;
  end if;
end $$;

update storage.buckets set public = false where id = 'nomina-recibos';

notify pgrst, 'reload schema';
