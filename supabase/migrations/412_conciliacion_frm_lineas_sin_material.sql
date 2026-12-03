-- 412 · Conciliación nota/emergencia ↔ factura: una línea sin material no aborta.
--
-- Antes (386): si una línea de la factura no empataba por código SAP (o alias), la RPC
-- devolvía «No se pudo vincular la línea … al catálogo» y no se podía conciliar nada.
-- Ej.: La Tienda del Pintor 00000284 (códigos MANGP/NIVEL, GLV-363, 32397 no están en
-- el catálogo).
--
-- Ahora:
--  1. Resolución por línea más amplia (ci_resolver_material_compra_linea):
--     material_id sugerido por la app (validado) → SKU → alias por código →
--     alias por descripción → línea de la propia nota/emergencia con el mismo nombre →
--     nombre exacto único en el catálogo de la entidad.
--  2. Si aún no hay material, la línea se guarda en contabilidad_compra_lineas con
--     material_id null (la columna lo permite, igual que la confirmación normal deja
--     líneas sin material fuera del ingreso) y se devuelve una advertencia.
--  3. compras_factura_lineas.material_id es NOT NULL: si alguna línea quedó sin material
--     se conservan las líneas existentes de la nota (lo que entró físicamente) y solo
--     se actualiza la cabecera.
--  4. La RPC sigue sin tocar inv_movimientos ni stock: el material ya entró con la
--     nota/emergencia. No hay doble ingreso.
--
-- Requiere 411 (ci_material_aliases). Los resolvers igual toleran que la tabla falte.

create or replace function public.ci_uuid_o_null(p_text text)
returns uuid
language sql
immutable
as $$
  select case
    when trim(coalesce(p_text, '')) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then trim(p_text)::uuid
    else null
  end;
$$;

-- SKU / alias por código. Igual que 250, pero no revienta si falta ci_material_aliases.
create or replace function public.ci_resolver_material_compra_sku(
  p_item_code text,
  p_entidad_id uuid
)
returns uuid
language plpgsql
stable
set search_path = public
as $$
declare
  v_norm text := public.ci_norm_sku_codigo(p_item_code);
  v_material uuid;
begin
  if v_norm = '' then
    return null;
  end if;

  select g.id into v_material
    from public.global_inventory g
   where public.ci_norm_sku_codigo(g.sap_code) = v_norm
     and (p_entidad_id is null or g.entidad_id = p_entidad_id)
   limit 1;

  if v_material is not null then
    return v_material;
  end if;

  if p_entidad_id is not null and to_regclass('public.ci_material_aliases') is not null then
    select a.material_id into v_material
      from public.ci_material_aliases a
     where a.entidad_id = p_entidad_id
       and a.alias_norm in (v_norm, lower(v_norm), public.ci_normalizar_alias_material(p_item_code))
     limit 1;
  end if;

  return v_material;
end;
$$;

create or replace function public.ci_resolver_material_compra_linea(
  p_item_code text,
  p_descripcion text,
  p_entidad_id uuid,
  p_material_hint uuid default null,
  p_recepcion_campo_id uuid default null
)
returns uuid
language plpgsql
stable
set search_path = public
as $$
declare
  v_material uuid;
  v_desc_norm text := public.ci_normalizar_alias_material(p_descripcion);
  v_ids uuid[];
begin
  -- 1. Sugerencia de la app (mismo resolver que «Cargar compra»), solo si existe y es de la entidad.
  if p_material_hint is not null then
    select g.id into v_material
      from public.global_inventory g
     where g.id = p_material_hint
       and (p_entidad_id is null or g.entidad_id is null or g.entidad_id = p_entidad_id)
     limit 1;
    if v_material is not null then
      return v_material;
    end if;
  end if;

  -- 2. SKU / alias por código.
  v_material := public.ci_resolver_material_compra_sku(p_item_code, p_entidad_id);
  if v_material is not null then
    return v_material;
  end if;

  if v_desc_norm = '' then
    return null;
  end if;

  -- 3. Alias aprendido por descripción.
  if p_entidad_id is not null and to_regclass('public.ci_material_aliases') is not null then
    select a.material_id into v_material
      from public.ci_material_aliases a
     where a.entidad_id = p_entidad_id
       and a.alias_norm = v_desc_norm
     limit 1;
    if v_material is not null then
      return v_material;
    end if;
  end if;

  -- 4. Línea de la propia nota/emergencia con la misma descripción o nombre de material.
  if p_recepcion_campo_id is not null then
    select array_agg(distinct l.material_id) into v_ids
      from public.ci_recepciones_campo_lineas l
      left join public.global_inventory g on g.id = l.material_id
     where l.recepcion_id = p_recepcion_campo_id
       and l.material_id is not null
       and (
         public.ci_normalizar_alias_material(l.descripcion) = v_desc_norm
         or public.ci_normalizar_alias_material(g.name) = v_desc_norm
       );
    if coalesce(array_length(v_ids, 1), 0) = 1 then
      return v_ids[1];
    end if;
  end if;

  -- 5. Nombre exacto (normalizado) y único en el catálogo de la entidad.
  select array_agg(g.id) into v_ids
    from (
      select g2.id
        from public.global_inventory g2
       where (p_entidad_id is null or g2.entidad_id = p_entidad_id)
         and public.ci_normalizar_alias_material(g2.name) = v_desc_norm
       limit 2
    ) g;
  if coalesce(array_length(v_ids, 1), 0) = 1 then
    return v_ids[1];
  end if;

  return null;
end;
$$;

comment on function public.ci_resolver_material_compra_linea(text, text, uuid, uuid, uuid) is
  'Material de una línea de factura para conciliación FRM: sugerencia app → SKU → alias → línea de la nota → nombre único. Null si no hay match seguro.';

-- ── RPC principal (misma firma que 386) ─────────────────────────────────────
create or replace function public.ci_conciliar_frm_con_factura_canal(
  p_recepcion_campo_id uuid,
  p_factura_canal_id uuid,
  p_extracted_override jsonb default null,
  p_nro_factura_fiscal text default null,
  p_monto_usd numeric default null,
  p_monto_ves numeric default null,
  p_compra_provisional_id uuid default null,
  p_tasa_bcv numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recepcion record;
  v_pendiente record;
  v_extracted jsonb;
  v_entidad_id uuid;
  v_compra_id uuid;
  v_purchase_invoice_id uuid;
  v_actualizo_provisional boolean := false;
  v_ya_existia boolean := false;
  v_nota text;
  v_obs text;
  v_fecha date;
  v_invoice_number text;
  v_supplier_name text;
  v_supplier_rif text;
  v_moneda text;
  v_total_lineas numeric := 0;
  v_total_manual numeric;
  v_montos record;
  v_item jsonb;
  v_desc text;
  v_codigo text;
  v_cantidad numeric;
  v_precio numeric;
  v_material_id uuid;
  v_lineas_ok int := 0;
  v_cf_id uuid;
  v_sin_material text[] := array[]::text[];
  v_hint uuid;
  v_reconstruir_cf boolean := true;
  v_advertencias jsonb := '[]'::jsonb;
begin
  if p_recepcion_campo_id is null or p_factura_canal_id is null then
    return jsonb_build_object('success', false, 'error', 'Factura y recepción de campo son obligatorias.');
  end if;

  select *
    into v_recepcion
    from public.ci_recepciones_campo r
   where r.id = p_recepcion_campo_id
   for update;

  if not found then
    return jsonb_build_object('success', false, 'error', 'Recepción de campo no encontrada.');
  end if;

  if v_recepcion.estado is distinct from 'registrado' then
    return jsonb_build_object('success', false, 'error', 'La recepción de campo no está activa para conciliar.');
  end if;

  if v_recepcion.factura_canal_pendiente_id is not null then
    return jsonb_build_object('success', false, 'error', 'Esta recepción ya fue conciliada con otra factura.');
  end if;

  if v_recepcion.tipo not in ('nota_entrega', 'emergencia') then
    return jsonb_build_object('success', false, 'error', 'Solo se concilian ingresos manuales (nota o emergencia).');
  end if;

  if v_recepcion.proyecto_id is null or v_recepcion.ubicacion_id is null then
    return jsonb_build_object('success', false, 'error', 'La recepción no tiene proyecto o ubicación válidos.');
  end if;

  select *
    into v_pendiente
    from public.ci_facturas_canal_pendientes f
   where f.id = p_factura_canal_id
   for update;

  if not found then
    return jsonb_build_object('success', false, 'error', 'Factura pendiente no encontrada.');
  end if;

  v_extracted := coalesce(p_extracted_override, v_pendiente.extracted, '{}'::jsonb);

  if p_nro_factura_fiscal is not null and trim(p_nro_factura_fiscal) <> '' then
    v_extracted := jsonb_set(v_extracted, '{invoice_number}', to_jsonb(trim(p_nro_factura_fiscal)), true);
  end if;

  if coalesce(trim(v_extracted->>'supplier_name'), '') = ''
     and coalesce(trim(v_extracted->>'invoice_number'), '') = '' then
    return jsonb_build_object('success', false, 'error', 'Sin datos fiscales en la factura. Edite o reenvíe el documento.');
  end if;

  if not public.ci_frm_moneda_confirmada(v_extracted->>'moneda') then
    return jsonb_build_object('success', false, 'error', 'Indique si la factura está en bolívares (Bs) o dólares (USD).');
  end if;

  v_entidad_id := coalesce(
    v_pendiente.entidad_id,
    (select p.entidad_id from public.ci_proyectos p where p.id = v_recepcion.proyecto_id limit 1)
  );

  v_compra_id := coalesce(p_compra_provisional_id, v_recepcion.contabilidad_compra_id);

  if p_compra_provisional_id is not null
     and v_recepcion.contabilidad_compra_id is not null
     and p_compra_provisional_id is distinct from v_recepcion.contabilidad_compra_id then
    return jsonb_build_object('success', false, 'error', 'La compra provisional no coincide con el FRM enlazado.');
  end if;

  v_fecha := coalesce(nullif(left(trim(v_extracted->>'date'), 10), '')::date, current_date);
  v_invoice_number := left(coalesce(nullif(trim(v_extracted->>'invoice_number'), ''), 'S/N'), 80);
  v_supplier_name := left(coalesce(nullif(trim(v_extracted->>'supplier_name'), ''), 'Proveedor'), 200);
  v_supplier_rif := left(coalesce(nullif(trim(v_extracted->>'supplier_rif'), ''), 'S/R'), 32);
  v_moneda := public.ci_frm_normalizar_moneda(v_extracted->>'moneda');

  -- Validar líneas del extracted
  if jsonb_typeof(v_extracted->'items') <> 'array'
     or jsonb_array_length(v_extracted->'items') = 0 then
    return jsonb_build_object('success', false, 'error', 'La factura fiscal no tiene líneas válidas.');
  end if;

  for v_item in select value from jsonb_array_elements(v_extracted->'items') loop
    v_desc := trim(coalesce(v_item->>'description', ''));
    if v_desc = '' then
      continue;
    end if;
    v_codigo := coalesce(v_item->>'item_code', '');
    v_hint := public.ci_uuid_o_null(v_item->>'material_id');
    v_material_id := public.ci_resolver_material_compra_linea(
      v_codigo, v_desc, v_entidad_id, v_hint, p_recepcion_campo_id
    );
    -- 412: una línea sin material ya no aborta la conciliación (antes devolvía error).
    -- Queda registrada en contabilidad sin material y se avisa al usuario.
    if v_material_id is null then
      v_sin_material := v_sin_material || left(v_desc, 120);
    end if;
    v_cantidad := greatest(coalesce((v_item->>'quantity')::numeric, 1), 0.0001);
    v_precio := greatest(coalesce((v_item->>'unit_price')::numeric, 0), 0);
    v_total_lineas := v_total_lineas + (v_cantidad * v_precio);
    v_lineas_ok := v_lineas_ok + 1;
  end loop;

  if v_lineas_ok = 0 then
    return jsonb_build_object('success', false, 'error', 'La factura fiscal no tiene líneas válidas.');
  end if;

  if coalesce(array_length(v_sin_material, 1), 0) > 0 then
    -- compras_factura_lineas.material_id es NOT NULL: si alguna línea no tiene material,
    -- se conservan las líneas de la nota/emergencia (lo que entró físicamente) y solo
    -- se actualiza la cabecera fiscal. contabilidad_compra_lineas sí admite material null.
    v_reconstruir_cf := false;
    v_advertencias := v_advertencias || jsonb_build_array(
      'Líneas sin material en catálogo (quedaron en contabilidad sin material; el stock no cambia): ' ||
      array_to_string(v_sin_material, ' · ')
    );
  end if;

  v_total_manual := coalesce(
    case
      when p_monto_usd is not null and v_moneda = 'USD' then p_monto_usd
      when p_monto_ves is not null and v_moneda = 'VES' then p_monto_ves
      when (v_extracted->>'total_amount')::numeric > 0 then (v_extracted->>'total_amount')::numeric
      else v_total_lineas
    end,
    v_total_lineas
  );

  select * into v_montos
    from public.ci_calc_montos_compra_bimonetario(v_total_manual, v_moneda, p_tasa_bcv);

  -- ── Ruta provisional (compra ya creada al ingresar FRM) ─────────────────
  if v_compra_id is not null then
    select c.id, c.purchase_invoice_id
      into v_compra_id, v_purchase_invoice_id
      from public.contabilidad_compras c
     where c.id = v_compra_id;

    if v_compra_id is null or v_purchase_invoice_id is null then
      return jsonb_build_object('success', false, 'error', 'La compra provisional del FRM no está enlazada correctamente.');
    end if;

    update public.purchase_invoices pi
       set invoice_number = v_invoice_number,
           supplier_name = v_supplier_name,
           supplier_rif = v_supplier_rif,
           date = v_fecha,
           status = 'REGISTRADA',
           proyecto_id = v_recepcion.proyecto_id,
           ubicacion_destino_id = v_recepcion.ubicacion_id,
           entidad_id = coalesce(v_entidad_id, pi.entidad_id),
           moneda = v_montos.moneda_original,
           moneda_original = v_montos.moneda_original,
           total_amount = v_montos.total_amount_legacy,
           monto_ves = v_montos.monto_ves,
           monto_usd = v_montos.monto_usd,
           tasa_bcv_ves_por_usd = v_montos.tasa_aplicada,
           total_amount_usd = v_montos.monto_usd,
           document_storage_path = coalesce(v_pendiente.document_storage_path, pi.document_storage_path),
           document_file_name = coalesce(v_pendiente.document_file_name, pi.document_file_name),
           document_mime_type = coalesce(v_pendiente.document_mime_type, pi.document_mime_type)
     where pi.id = v_purchase_invoice_id;

    delete from public.contabilidad_compra_lineas where compra_id = v_compra_id;

    for v_item in select value from jsonb_array_elements(v_extracted->'items') loop
      v_desc := trim(coalesce(v_item->>'description', ''));
      if v_desc = '' then continue; end if;
      v_codigo := coalesce(v_item->>'item_code', '');
      v_material_id := public.ci_resolver_material_compra_linea(
        v_codigo, v_desc, v_entidad_id, public.ci_uuid_o_null(v_item->>'material_id'), p_recepcion_campo_id
      );
      v_cantidad := greatest(coalesce((v_item->>'quantity')::numeric, 1), 0.0001);
      v_precio := greatest(coalesce((v_item->>'unit_price')::numeric, 0), 0);
      insert into public.contabilidad_compra_lineas (
        compra_id, material_id, descripcion, item_code, unidad, cantidad, precio_unitario, subtotal
      ) values (
        v_compra_id,
        v_material_id,
        v_desc,
        nullif(trim(v_codigo), ''),
        coalesce(nullif(trim(v_item->>'unit'), ''), 'UND'),
        v_cantidad,
        v_precio,
        round(v_cantidad * v_precio, 2)
      );
    end loop;

    update public.contabilidad_compras cc
       set invoice_number = v_invoice_number,
           supplier_name = v_supplier_name,
           supplier_rif = v_supplier_rif,
           fecha = v_fecha,
           moneda = v_montos.moneda_original,
           moneda_original = v_montos.moneda_original,
           total_amount = v_montos.total_amount_legacy,
           monto_ves = v_montos.monto_ves,
           monto_usd = v_montos.monto_usd,
           tasa_bcv_ves_por_usd = v_montos.tasa_aplicada,
           total_amount_usd = v_montos.monto_usd,
           ubicacion_destino_id = v_recepcion.ubicacion_id,
           ingresado_almacen_at = coalesce(cc.ingresado_almacen_at, now()),
           origen = 'FRM_CONCILIADO',
           entidad_id = coalesce(v_entidad_id, cc.entidad_id),
           document_storage_path = coalesce(v_pendiente.document_storage_path, cc.document_storage_path),
           document_file_name = coalesce(v_pendiente.document_file_name, cc.document_file_name)
     where cc.id = v_compra_id;

    select cf.id into v_cf_id
      from public.compras_facturas cf
     where cf.purchase_invoice_id = v_purchase_invoice_id
     limit 1;

    if v_cf_id is not null then
      update public.compras_facturas
         set numero_factura = v_invoice_number,
             proveedor_rif = v_supplier_rif,
             proveedor_nombre = v_supplier_name,
             fecha_emision = v_fecha,
             subtotal = v_montos.monto_ves,
             total = v_montos.monto_ves,
             updated_at = now()
       where id = v_cf_id;

      if v_reconstruir_cf then
      delete from public.compras_factura_lineas where factura_id = v_cf_id;

      for v_item in select value from jsonb_array_elements(v_extracted->'items') loop
        v_desc := trim(coalesce(v_item->>'description', ''));
        if v_desc = '' then continue; end if;
        v_codigo := coalesce(v_item->>'item_code', '');
        v_material_id := public.ci_resolver_material_compra_linea(
        v_codigo, v_desc, v_entidad_id, public.ci_uuid_o_null(v_item->>'material_id'), p_recepcion_campo_id
      );
        v_cantidad := greatest(coalesce((v_item->>'quantity')::numeric, 1), 0.0001);
        v_precio := greatest(coalesce((v_item->>'unit_price')::numeric, 0), 0);
        insert into public.compras_factura_lineas (
          factura_id, material_id, descripcion, cantidad, precio_unitario, requiere_serie
        ) values (
          v_cf_id, v_material_id, left(v_desc, 500), v_cantidad, v_precio, false
        );
      end loop;
      end if;
    end if;

    v_actualizo_provisional := true;
    v_ya_existia := true;

  else
    -- ── Ruta sin compra provisional (FRM antiguo sin contabilidad_compra_id) ─
    if v_pendiente.estado = 'confirmado' and v_pendiente.purchase_invoice_id is not null then
      select c.id into v_compra_id
        from public.contabilidad_compras c
       where c.purchase_invoice_id = v_pendiente.purchase_invoice_id
       limit 1;
      v_purchase_invoice_id := v_pendiente.purchase_invoice_id;
      v_ya_existia := true;
    elsif v_pendiente.estado not in ('extraido', 'error', 'aprobado_sistema', 'procesando') then
      return jsonb_build_object(
        'success', false,
        'error', 'Estado no válido para conciliar: ' || coalesce(v_pendiente.estado, '?')
      );
    else
      v_purchase_invoice_id := coalesce(v_pendiente.purchase_invoice_id, gen_random_uuid());

      if v_pendiente.purchase_invoice_id is null then
        insert into public.purchase_invoices (
          id, invoice_number, supplier_name, supplier_rif, date, status,
          proyecto_id, ubicacion_destino_id, entidad_id,
          moneda, moneda_original, total_amount, monto_ves, monto_usd,
          tasa_bcv_ves_por_usd, total_amount_usd,
          document_storage_path, document_file_name, document_mime_type
        ) values (
          v_purchase_invoice_id,
          v_invoice_number, v_supplier_name, v_supplier_rif, v_fecha, 'REGISTRADA',
          v_recepcion.proyecto_id, v_recepcion.ubicacion_id, v_entidad_id,
          v_montos.moneda_original, v_montos.moneda_original,
          v_montos.total_amount_legacy, v_montos.monto_ves, v_montos.monto_usd,
          v_montos.tasa_aplicada, v_montos.monto_usd,
          v_pendiente.document_storage_path, v_pendiente.document_file_name, v_pendiente.document_mime_type
        );
      else
        update public.purchase_invoices pi
           set invoice_number = v_invoice_number,
               supplier_name = v_supplier_name,
               supplier_rif = v_supplier_rif,
               date = v_fecha,
               status = 'REGISTRADA',
               proyecto_id = v_recepcion.proyecto_id,
               ubicacion_destino_id = v_recepcion.ubicacion_id,
               entidad_id = coalesce(v_entidad_id, pi.entidad_id),
               moneda = v_montos.moneda_original,
               moneda_original = v_montos.moneda_original,
               total_amount = v_montos.total_amount_legacy,
               monto_ves = v_montos.monto_ves,
               monto_usd = v_montos.monto_usd,
               tasa_bcv_ves_por_usd = v_montos.tasa_aplicada,
               total_amount_usd = v_montos.monto_usd
         where pi.id = v_purchase_invoice_id;
      end if;

      select c.id into v_compra_id
        from public.contabilidad_compras c
       where c.purchase_invoice_id = v_purchase_invoice_id
       limit 1;

      if v_compra_id is null then
        insert into public.contabilidad_compras (
          purchase_invoice_id, invoice_number, supplier_rif, supplier_name, fecha,
          total_amount, moneda, moneda_original, monto_ves, monto_usd,
          tasa_bcv_ves_por_usd, total_amount_usd, origen, estado,
          proyecto_id, ubicacion_destino_id, entidad_id,
          document_storage_path, document_file_name, ingresado_almacen_at
        ) values (
          v_purchase_invoice_id, v_invoice_number, v_supplier_rif, v_supplier_name, v_fecha,
          v_montos.total_amount_legacy, v_montos.moneda_original, v_montos.moneda_original,
          v_montos.monto_ves, v_montos.monto_usd, v_montos.tasa_aplicada, v_montos.monto_usd,
          'FRM_CONCILIADO', 'REGISTRADA',
          v_recepcion.proyecto_id, v_recepcion.ubicacion_id, v_entidad_id,
          v_pendiente.document_storage_path, v_pendiente.document_file_name, now()
        )
        returning id into v_compra_id;

        for v_item in select value from jsonb_array_elements(v_extracted->'items') loop
          v_desc := trim(coalesce(v_item->>'description', ''));
          if v_desc = '' then continue; end if;
          v_codigo := coalesce(v_item->>'item_code', '');
          v_material_id := public.ci_resolver_material_compra_linea(
        v_codigo, v_desc, v_entidad_id, public.ci_uuid_o_null(v_item->>'material_id'), p_recepcion_campo_id
      );
          v_cantidad := greatest(coalesce((v_item->>'quantity')::numeric, 1), 0.0001);
          v_precio := greatest(coalesce((v_item->>'unit_price')::numeric, 0), 0);
          insert into public.contabilidad_compra_lineas (
            compra_id, material_id, descripcion, item_code, unidad, cantidad, precio_unitario, subtotal
          ) values (
            v_compra_id, v_material_id, v_desc, nullif(trim(v_codigo), ''),
            coalesce(nullif(trim(v_item->>'unit'), ''), 'UND'),
            v_cantidad, v_precio, round(v_cantidad * v_precio, 2)
          );
        end loop;
      else
        v_ya_existia := true;
      end if;
    end if;
  end if;

  update public.ci_facturas_canal_pendientes
     set estado = 'confirmado',
         purchase_invoice_id = v_purchase_invoice_id,
         proyecto_id = v_recepcion.proyecto_id,
         ubicacion_destino_id = v_recepcion.ubicacion_id,
         entidad_id = coalesce(v_entidad_id, entidad_id),
         extracted = v_extracted,
         mensaje_error = null,
         updated_at = now()
   where id = p_factura_canal_id;

  v_nota := case
    when v_actualizo_provisional then
      'Conciliado fiscal sobre compra provisional ' || v_compra_id::text ||
      ' · factura canal ' || p_factura_canal_id::text
    else
      'Conciliado factura canal ' || p_factura_canal_id::text ||
      ' · compra ' || v_compra_id::text
  end;

  v_obs := trim(coalesce(v_recepcion.observaciones, ''));
  if v_obs <> '' then
    v_obs := v_obs || E'\n' || v_nota;
  else
    v_obs := v_nota;
  end if;

  update public.ci_recepciones_campo
     set factura_canal_pendiente_id = p_factura_canal_id,
         contabilidad_compra_id = v_compra_id,
         observaciones = v_obs,
         updated_at = now()
   where id = p_recepcion_campo_id;

  if not v_actualizo_provisional then
    update public.contabilidad_compras
       set ingresado_almacen_at = coalesce(ingresado_almacen_at, now())
     where id = v_compra_id;
  end if;

  return jsonb_build_object(
    'success', true,
    'message', 'Conciliación FRM completada sin duplicar stock.',
    'compra_id', v_compra_id,
    'purchase_invoice_id', v_purchase_invoice_id,
    'recepcion_campo_id', p_recepcion_campo_id,
    'ya_existia', v_ya_existia,
    'actualizo_provisional', v_actualizo_provisional,
    'lineas_sin_material', to_jsonb(v_sin_material),
    'advertencias', v_advertencias
  );

exception
  when others then
    return jsonb_build_object('success', false, 'error', sqlerrm);
end;
$$;

comment on function public.ci_conciliar_frm_con_factura_canal(uuid, uuid, jsonb, text, numeric, numeric, uuid, numeric) is
  'Concilia factura fiscal (canal) con FRM sin tocar stock. Líneas sin material: se registran sin material y se devuelven en lineas_sin_material/advertencias (412).';

-- Solo servidor (paridad con 356/386).
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in (
         'ci_conciliar_frm_con_factura_canal',
         'ci_resolver_material_compra_linea',
         'ci_resolver_material_compra_sku'
       )
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
