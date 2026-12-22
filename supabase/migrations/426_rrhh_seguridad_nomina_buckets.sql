-- 426 · Seguridad: nómina por entidad + buckets de talento privados
--
-- 1) ci_nomina_obra_* y prestaciones: cualquier authenticated veía todas las
--    empresas (using true). Pasa a ci_tiene_permiso_en_entidad vía la obra.
--    super_admin (y admin mapeado a super_admin en BD) sigue viendo todo.
-- 2) Buckets talento-firmas, talento-public, documentos_rrhh, ci-talento-media
--    dejan de ser públicos. No se borran ni se mueven archivos.
--    Las URLs públicas antiguas dejan de servir; el código usa signed URLs.
--
-- Idempotente. Defensivo en Preview vacío.
-- NO APLICAR en producción desde este PR: solo el archivo.
-- Riesgo al aplicar: fotos de cédula/firma embebidas con getPublicUrl dejan de
-- cargar hasta el deploy que firma las URLs.

-- ── Nómina / prestaciones ────────────────────────────────────────────────
do $$
declare
  p record;
  t text;
  tablas text[] := array[
    'ci_nomina_obra_periodos',
    'ci_nomina_obra_items',
    'ci_nomina_obra_adelantos',
    'ci_prestaciones_saldo',
    'ci_prestaciones_adelantos'
  ];
begin
  if to_regprocedure('public.ci_tiene_permiso_en_entidad(text, uuid)') is null then
    raise notice '426: ci_tiene_permiso_en_entidad no existe; se omiten políticas de nómina';
  else
    foreach t in array tablas loop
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
    end loop;

    if to_regclass('public.ci_nomina_obra_periodos') is not null
       and to_regclass('public.ci_proyectos') is not null then
      execute $p$
        create policy ci_nomina_obra_periodos_equipo
          on public.ci_nomina_obra_periodos
          for all to authenticated
          using (
            public.ci_tiene_permiso_en_entidad(
              'equipo.gestionar',
              (select pr.entidad_id from public.ci_proyectos pr where pr.id = proyecto_id)
            )
          )
          with check (
            public.ci_tiene_permiso_en_entidad(
              'equipo.gestionar',
              (select pr.entidad_id from public.ci_proyectos pr where pr.id = proyecto_id)
            )
          )
      $p$;
    end if;

    if to_regclass('public.ci_nomina_obra_items') is not null
       and to_regclass('public.ci_nomina_obra_periodos') is not null
       and to_regclass('public.ci_proyectos') is not null then
      execute $p$
        create policy ci_nomina_obra_items_equipo
          on public.ci_nomina_obra_items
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

    if to_regclass('public.ci_nomina_obra_adelantos') is not null
       and to_regclass('public.ci_proyectos') is not null then
      execute $p$
        create policy ci_nomina_obra_adelantos_equipo
          on public.ci_nomina_obra_adelantos
          for all to authenticated
          using (
            public.ci_tiene_permiso_en_entidad(
              'equipo.gestionar',
              (select pr.entidad_id from public.ci_proyectos pr where pr.id = proyecto_id)
            )
          )
          with check (
            public.ci_tiene_permiso_en_entidad(
              'equipo.gestionar',
              (select pr.entidad_id from public.ci_proyectos pr where pr.id = proyecto_id)
            )
          )
      $p$;
    end if;

    if to_regclass('public.ci_prestaciones_saldo') is not null
       and to_regclass('public.ci_proyectos') is not null then
      execute $p$
        create policy ci_prestaciones_saldo_equipo
          on public.ci_prestaciones_saldo
          for all to authenticated
          using (
            public.ci_tiene_permiso_en_entidad(
              'equipo.gestionar',
              (select pr.entidad_id from public.ci_proyectos pr where pr.id = proyecto_id)
            )
          )
          with check (
            public.ci_tiene_permiso_en_entidad(
              'equipo.gestionar',
              (select pr.entidad_id from public.ci_proyectos pr where pr.id = proyecto_id)
            )
          )
      $p$;
    end if;

    -- Tabla legado (fuera de la cadena en algunos entornos): aislar por obra o por empleado.
    if to_regclass('public.ci_prestaciones_adelantos') is not null then
      if exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'ci_prestaciones_adelantos'
          and column_name = 'proyecto_id'
      ) and to_regclass('public.ci_proyectos') is not null then
        execute $p$
          create policy ci_prestaciones_adelantos_equipo
            on public.ci_prestaciones_adelantos
            for all to authenticated
            using (
              public.ci_tiene_permiso_en_entidad(
                'equipo.gestionar',
                (select pr.entidad_id from public.ci_proyectos pr where pr.id = proyecto_id)
              )
            )
            with check (
              public.ci_tiene_permiso_en_entidad(
                'equipo.gestionar',
                (select pr.entidad_id from public.ci_proyectos pr where pr.id = proyecto_id)
              )
            )
        $p$;
      elsif exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'ci_prestaciones_adelantos'
          and column_name = 'empleado_id'
      ) and to_regclass('public.ci_empleados') is not null then
        execute $p$
          create policy ci_prestaciones_adelantos_equipo
            on public.ci_prestaciones_adelantos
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
    end if;
  end if;
end $$;

-- ── Storage: buckets privados (archivos se quedan; solo deja de ser público) ─
update storage.buckets
set public = false
where id in ('talento-firmas', 'talento-public', 'documentos_rrhh', 'ci-talento-media');

-- Quitar lecturas anónimas. El postulante puede INSERT en talento-public
-- (fotos de cédula/frente); no puede listar ni leer. El servidor firma URLs.
do $$
declare
  p record;
begin
  if to_regclass('storage.objects') is null then
    return;
  end if;

  for p in
    select policyname
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and (
        policyname ilike '%talento_firmas%'
        or policyname ilike '%talento-firmas%'
        or policyname ilike '%talento_public%'
        or policyname ilike '%talento-public%'
        or policyname ilike '%documentos_rrhh%'
        or policyname ilike '%ci_talento_media%'
        or policyname ilike '%ci-talento-media%'
        or policyname = 'Public Access to Gacetas'
      )
  loop
    execute format('drop policy if exists %I on storage.objects', p.policyname);
  end loop;

  -- talento-public: el candidato sube (INSERT anon); no SELECT anon.
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'talento_public_insert_anon_426'
  ) then
    execute $p$
      create policy talento_public_insert_anon_426 on storage.objects
        for insert to anon
        with check (bucket_id = 'talento-public')
    $p$;
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'talento_public_select_auth_426'
  ) then
    execute $p$
      create policy talento_public_select_auth_426 on storage.objects
        for select to authenticated
        using (bucket_id = 'talento-public')
    $p$;
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'talento_public_insert_auth_426'
  ) then
    execute $p$
      create policy talento_public_insert_auth_426 on storage.objects
        for insert to authenticated
        with check (bucket_id = 'talento-public')
    $p$;
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'talento_firmas_select_auth_426'
  ) then
    execute $p$
      create policy talento_firmas_select_auth_426 on storage.objects
        for select to authenticated
        using (bucket_id = 'talento-firmas')
    $p$;
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'documentos_rrhh_select_auth_426'
  ) then
    execute $p$
      create policy documentos_rrhh_select_auth_426 on storage.objects
        for select to authenticated
        using (bucket_id = 'documentos_rrhh')
    $p$;
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'ci_talento_media_select_auth_426'
  ) then
    execute $p$
      create policy ci_talento_media_select_auth_426 on storage.objects
        for select to authenticated
        using (bucket_id = 'ci-talento-media')
    $p$;
  end if;
end $$;

notify pgrst, 'reload schema';
