-- 410 · Préstamo/transferencia en recepción de campo + números internos únicos.
--
-- 1) tipo 'prestamo' en ci_recepciones_campo (sin compra ni gasto de obra).
-- 2) Origen del préstamo (ubicación del sistema o texto libre) y flag de salida pendiente.
-- 3) Número de documento original del usuario vs. número interno generado.
-- 4) RIF placeholder (S/R) no colapsa proveedores distintos en el índice único de facturas.
-- 5) RPC ci_registrar_ingreso_manual_campo acepta tipo prestamo.
--
-- No modifica datos. Aplicar en SQL Editor de producción cuando Luis apruebe.

-- ── Columnas préstamo / documento interno ───────────────────────────────────
alter table public.ci_recepciones_campo
  add column if not exists origen_prestamo_ubicacion_id uuid references public.inv_ubicaciones (id) on delete set null,
  add column if not exists origen_prestamo_texto text,
  add column if not exists transferencia_id uuid,
  add column if not exists salida_origen_pendiente boolean not null default false,
  add column if not exists num_doc_usuario text,
  add column if not exists documento_interno boolean not null default false;

do $$
declare
  cname text;
begin
  select conname into cname
    from pg_constraint
   where conrelid = 'public.ci_recepciones_campo'::regclass
     and contype = 'c'
     and pg_get_constraintdef(oid) ~* 'tipo'
     and pg_get_constraintdef(oid) ~* 'nota_entrega'
   limit 1;
  if cname is not null then
    execute format('alter table public.ci_recepciones_campo drop constraint %I', cname);
  end if;
end $$;

alter table public.ci_recepciones_campo
  drop constraint if exists ci_recepciones_campo_tipo_check;

alter table public.ci_recepciones_campo
  add constraint ci_recepciones_campo_tipo_check
  check (tipo in ('nota_entrega', 'emergencia', 'factura_canal', 'prestamo'));

create index if not exists idx_ci_recepciones_campo_origen_prestamo
  on public.ci_recepciones_campo (origen_prestamo_ubicacion_id)
  where origen_prestamo_ubicacion_id is not null;

comment on column public.ci_recepciones_campo.origen_prestamo_texto is
  'Origen libre del préstamo cuando no hay almacén del sistema (p. ej. Juan Griego).';
comment on column public.ci_recepciones_campo.salida_origen_pendiente is
  'true si no se pudo descontar stock en el origen (texto libre o error de stock).';
comment on column public.ci_recepciones_campo.num_doc_usuario is
  'Número tecleado por el depositario (S/N, Si…) antes de generar el interno.';
comment on column public.ci_recepciones_campo.documento_interno is
  'true si num_doc es un correlativo interno (EMG-<obra>-<fecha>-<seq>).';
comment on column public.ci_recepciones_campo.transferencia_id is
  'Reservado. No se usa transferencias_inventario al completar (duplicaría stock destino: el RPC ya entra). La salida se hace con inv_stock_apply_delta.';

-- ── Unicidad facturas: S/R no agrupa proveedores distintos ──────────────────
-- EMG-S/N + S/R ocupaba un solo cupo para todos los proveedores. El índice por
-- RIF real se mantiene; con RIF placeholder la unicidad es (nombre, número)
-- y se excluyen documentos genéricos (SN, EMGSN, SI, 0).

drop index if exists public.uq_purchase_invoices_rif_numero;
create unique index uq_purchase_invoices_rif_numero
  on public.purchase_invoices (
    upper(regexp_replace(coalesce(supplier_rif, ''), '[^A-Za-z0-9]', '', 'g')),
    upper(regexp_replace(coalesce(invoice_number, ''), '[^A-Za-z0-9]', '', 'g'))
  )
  where coalesce(supplier_rif, '') <> ''
    and coalesce(invoice_number, '') <> ''
    and upper(regexp_replace(coalesce(supplier_rif, ''), '[^A-Za-z0-9]', '', 'g'))
        not in ('SR', 'SINRIF', 'SINR', '0')
    and upper(regexp_replace(coalesce(invoice_number, ''), '[^A-Za-z0-9]', '', 'g'))
        not in ('SN', 'SI', 'NO', '0', 'EMGSN', 'NESN', 'INGSN', 'EMGSI', 'NESI');

create unique index if not exists uq_purchase_invoices_nombre_numero_sin_rif
  on public.purchase_invoices (
    upper(regexp_replace(coalesce(supplier_name, ''), '[^A-Za-z0-9]', '', 'g')),
    upper(regexp_replace(coalesce(invoice_number, ''), '[^A-Za-z0-9]', '', 'g'))
  )
  where (
      coalesce(supplier_rif, '') = ''
      or upper(regexp_replace(coalesce(supplier_rif, ''), '[^A-Za-z0-9]', '', 'g'))
         in ('SR', 'SINRIF', 'SINR', '0')
    )
    and coalesce(supplier_name, '') <> ''
    and coalesce(invoice_number, '') <> ''
    and upper(regexp_replace(coalesce(invoice_number, ''), '[^A-Za-z0-9]', '', 'g'))
        not in ('SN', 'SI', 'NO', '0', 'EMGSN', 'NESN', 'INGSN', 'EMGSI', 'NESI');

drop index if exists public.uq_facturas_canal_rif_numero;
create unique index uq_facturas_canal_rif_numero
  on public.ci_facturas_canal_pendientes (
    upper(regexp_replace(coalesce(extracted->>'supplier_rif', ''), '[^A-Za-z0-9]', '', 'g')),
    upper(regexp_replace(coalesce(extracted->>'invoice_number', ''), '[^A-Za-z0-9]', '', 'g'))
  )
  where coalesce(estado, '') <> 'error'
    and coalesce(extracted->>'supplier_rif', '') <> ''
    and coalesce(extracted->>'invoice_number', '') <> ''
    and upper(regexp_replace(coalesce(extracted->>'supplier_rif', ''), '[^A-Za-z0-9]', '', 'g'))
        not in ('SR', 'SINRIF', 'SINR', '0')
    and upper(regexp_replace(coalesce(extracted->>'invoice_number', ''), '[^A-Za-z0-9]', '', 'g'))
        not in ('SN', 'SI', 'NO', '0', 'EMGSN', 'NESN', 'INGSN', 'EMGSI', 'NESI');

create unique index if not exists uq_facturas_canal_nombre_numero_sin_rif
  on public.ci_facturas_canal_pendientes (
    upper(regexp_replace(coalesce(extracted->>'supplier_name', ''), '[^A-Za-z0-9]', '', 'g')),
    upper(regexp_replace(coalesce(extracted->>'invoice_number', ''), '[^A-Za-z0-9]', '', 'g'))
  )
  where coalesce(estado, '') <> 'error'
    and (
      coalesce(extracted->>'supplier_rif', '') = ''
      or upper(regexp_replace(coalesce(extracted->>'supplier_rif', ''), '[^A-Za-z0-9]', '', 'g'))
         in ('SR', 'SINRIF', 'SINR', '0')
    )
    and coalesce(extracted->>'supplier_name', '') <> ''
    and coalesce(extracted->>'invoice_number', '') <> ''
    and upper(regexp_replace(coalesce(extracted->>'invoice_number', ''), '[^A-Za-z0-9]', '', 'g'))
        not in ('SN', 'SI', 'NO', '0', 'EMGSN', 'NESN', 'INGSN', 'EMGSI', 'NESI');

create or replace function public.ci_registrar_ingreso_manual_campo(
  p_proyecto_id uuid,
  p_ubicacion_id uuid,
  p_proveedor_id uuid,
  p_tipo varchar,
  p_num_doc varchar,
  p_lineas jsonb,
  p_usuario_id uuid,
  p_procura_id uuid default null,
  p_idempotency_key uuid default null,
  p_precarga_id uuid default null,
  p_proveedor_nombre text default null,
  p_soporte_storage_path text default null,
  p_soporte_file_name text default null,
  p_soporte_mime_type text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recepcion_id uuid;
  v_line jsonb;
  v_material_id uuid;
  v_cantidad numeric;
  v_unidad text;
  v_descripcion text;
  v_obs text;
  v_forma text;
  v_soporte_path text;
  v_soporte_name text;
  v_soporte_mime text;
  v_orden integer := 0;
  v_tipo text;
  v_proy_ent uuid;
  v_ubi_proy uuid;
  v_ubi_ent uuid;
  v_ubi_activo boolean;
  v_precarga record;
  v_prov_nombre text;
  v_sop_path text;
  v_sop_name text;
  v_sop_mime text;
begin
  if p_proyecto_id is null or p_ubicacion_id is null then
    raise exception 'proyecto_id y ubicacion_id son obligatorios';
  end if;

  if p_idempotency_key is not null then
    select r.id into v_recepcion_id
      from public.ci_recepciones_campo r
     where r.idempotency_key = p_idempotency_key;
    if v_recepcion_id is not null then
      return v_recepcion_id;
    end if;
  end if;

  if p_precarga_id is not null then
    select *
      into v_precarga
      from public.ci_notas_precargadas
     where id = p_precarga_id
     for update;
    if not found then
      raise exception 'Nota precargada no encontrada';
    end if;
    if v_precarga.proyecto_id is distinct from p_proyecto_id then
      raise exception 'La nota precargada no pertenece a esta obra';
    end if;
    if v_precarga.estado = 'ingresada' and v_precarga.recepcion_id is not null then
      return v_precarga.recepcion_id;
    end if;
    if v_precarga.estado is distinct from 'pendiente' then
      raise exception 'La nota precargada no está pendiente (estado: %)', v_precarga.estado;
    end if;
  end if;

  if p_procura_id is not null and not exists (
    select 1 from public.ci_procuras where id = p_procura_id
  ) then
    raise exception 'Procura no encontrada: %', p_procura_id;
  end if;

  v_tipo := lower(trim(coalesce(p_tipo, '')));
  if v_tipo not in ('nota_entrega', 'emergencia', 'factura_canal', 'prestamo') then
    raise exception 'tipo inválido: %', p_tipo;
  end if;

  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then
    raise exception 'Debe indicar al menos una línea de material';
  end if;

  select p.entidad_id into v_proy_ent
    from public.ci_proyectos p
   where p.id = p_proyecto_id;
  if v_proy_ent is null and not exists (select 1 from public.ci_proyectos where id = p_proyecto_id) then
    raise exception 'Proyecto no encontrado';
  end if;

  select u.ci_proyecto_id, u.entidad_id, u.activo
    into v_ubi_proy, v_ubi_ent, v_ubi_activo
    from public.inv_ubicaciones u
   where u.id = p_ubicacion_id;
  if not found then
    raise exception 'Ubicación de inventario no encontrada o inactiva';
  end if;
  if v_ubi_activo is distinct from true then
    raise exception 'Ubicación de inventario no encontrada o inactiva';
  end if;
  if v_ubi_proy is not null then
    if v_ubi_proy is distinct from p_proyecto_id then
      raise exception 'La ubicación no pertenece a esta obra';
    end if;
  elsif v_ubi_ent is null or v_proy_ent is null or v_ubi_ent is distinct from v_proy_ent then
    raise exception 'La ubicación no pertenece a esta obra';
  end if;

  if p_proveedor_id is not null and not exists (select 1 from public.empresas where id = p_proveedor_id) then
    raise exception 'Proveedor (empresa) no encontrado';
  end if;

  v_prov_nombre := coalesce(nullif(trim(p_proveedor_nombre), ''), '');
  v_sop_path := nullif(trim(p_soporte_storage_path), '');
  v_sop_name := nullif(trim(p_soporte_file_name), '');
  v_sop_mime := nullif(trim(p_soporte_mime_type), '');
  if p_precarga_id is not null then
    if v_prov_nombre = '' then
      v_prov_nombre := coalesce(nullif(trim(v_precarga.proveedor_nombre), ''), '');
    end if;
    if v_sop_path is null then
      v_sop_path := nullif(trim(v_precarga.soporte_storage_path), '');
      v_sop_name := coalesce(v_sop_name, nullif(trim(v_precarga.soporte_file_name), ''));
      v_sop_mime := coalesce(v_sop_mime, nullif(trim(v_precarga.soporte_mime_type), ''));
    end if;
  end if;

  begin
    insert into public.ci_recepciones_campo (
      proyecto_id,
      ubicacion_id,
      proveedor_id,
      proveedor_nombre,
      tipo,
      num_doc,
      registrado_por,
      estado,
      procura_id,
      idempotency_key,
      soporte_storage_path,
      soporte_file_name,
      soporte_mime_type
    )
    values (
      p_proyecto_id,
      p_ubicacion_id,
      p_proveedor_id,
      v_prov_nombre,
      v_tipo,
      coalesce(nullif(trim(p_num_doc), ''), 'S/N'),
      p_usuario_id,
      'registrado',
      p_procura_id,
      p_idempotency_key,
      v_sop_path,
      v_sop_name,
      v_sop_mime
    )
    returning id into v_recepcion_id;
  exception
    when unique_violation then
      select r.id into v_recepcion_id
        from public.ci_recepciones_campo r
       where r.idempotency_key = p_idempotency_key;
      if v_recepcion_id is not null then
        return v_recepcion_id;
      end if;
      raise;
  end;

  for v_line in select value from jsonb_array_elements(p_lineas)
  loop
    v_material_id := nullif(trim(v_line->>'material_id'), '')::uuid;
    v_cantidad := (v_line->>'cantidad')::numeric;
    v_unidad := coalesce(nullif(trim(v_line->>'unidad'), ''), 'UND');
    v_descripcion := coalesce(nullif(trim(v_line->>'descripcion'), ''), '');
    v_obs := nullif(trim(v_line->>'observaciones'), '');
    v_forma := lower(trim(coalesce(v_line->>'forma_ingreso', 'sin_nota')));
    if v_forma not in ('con_factura', 'con_nota', 'sin_nota', 'pendiente_factura') then
      v_forma := 'sin_nota';
    end if;
    v_soporte_path := nullif(trim(v_line->>'soporte_storage_path'), '');
    v_soporte_name := nullif(trim(v_line->>'soporte_file_name'), '');
    v_soporte_mime := nullif(trim(v_line->>'soporte_mime_type'), '');

    if v_material_id is null then
      raise exception 'Cada línea debe incluir material_id válido';
    end if;
    if v_cantidad is null or v_cantidad <= 0 then
      raise exception 'Cantidad inválida en línea de material %', v_material_id;
    end if;
    if not exists (select 1 from public.global_inventory where id = v_material_id) then
      raise exception 'Material % no existe en global_inventory', v_material_id;
    end if;

    if v_descripcion = '' then
      select coalesce(g.name, 'Material') into v_descripcion
      from public.global_inventory g where g.id = v_material_id;
    end if;

    v_orden := v_orden + 1;

    insert into public.ci_recepciones_campo_lineas (
      recepcion_id,
      material_id,
      cantidad,
      unidad,
      descripcion,
      observaciones,
      forma_ingreso,
      soporte_storage_path,
      soporte_file_name,
      soporte_mime_type,
      orden
    )
    values (
      v_recepcion_id,
      v_material_id,
      v_cantidad,
      v_unidad,
      v_descripcion,
      v_obs,
      v_forma,
      v_soporte_path,
      v_soporte_name,
      v_soporte_mime,
      v_orden
    );

    perform public.inv_stock_apply_delta(
      p_ubicacion_id,
      v_material_id,
      v_cantidad,
      0,
      0,
      'recepcion_campo',
      'ci_recepciones_campo',
      v_recepcion_id,
      null,
      format('Ingreso campo %s · %s', v_tipo, coalesce(nullif(trim(p_num_doc), ''), 'S/N'))
    );
  end loop;

  if p_precarga_id is not null then
    update public.ci_notas_precargadas
       set estado = 'ingresada',
           recepcion_id = v_recepcion_id,
           ingresada_at = now(),
           updated_at = now()
     where id = p_precarga_id
       and estado = 'pendiente';
  end if;

  return v_recepcion_id;
end;
$$;

comment on function public.ci_registrar_ingreso_manual_campo(
  uuid, uuid, uuid, varchar, varchar, jsonb, uuid, uuid, uuid, uuid, text, text, text, text
) is
  'FRM Telegram/web: recepción + stock atómicos. Acepta tipo prestamo. Idempotente por p_idempotency_key.';

do $$
declare
  f regprocedure;
begin
  select p.oid::regprocedure into f
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'ci_registrar_ingreso_manual_campo'
   order by p.pronargs desc
   limit 1;
  if f is not null then
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end if;
end $$;

notify pgrst, 'reload schema';
