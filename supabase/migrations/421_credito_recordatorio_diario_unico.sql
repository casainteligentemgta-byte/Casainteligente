-- 421 · Un recordatorio Telegram de crédito por factura y día civil (America/Caracas).
-- La 405 deduplicaba por (factura, tipo, día, chat): un cron repetido volvía a avisar.
-- Unique (purchase_invoice_id, enviado_el). Destinatarios distintos de la misma
-- corrida siguen recibiendo el aviso; una segunda corrida el mismo día no.

begin;

do $$
begin
  if to_regclass('public.contabilidad_credito_recordatorios') is null then
    return;
  end if;

  alter table public.contabilidad_credito_recordatorios
    drop constraint if exists contabilidad_credito_recordatorios_unico;

  delete from public.contabilidad_credito_recordatorios as a
  where a.id not in (
    select kept.id
    from (
      select distinct on (purchase_invoice_id, enviado_el) id
      from public.contabilidad_credito_recordatorios
      order by purchase_invoice_id, enviado_el, created_at asc, id asc
    ) as kept
  );

  alter table public.contabilidad_credito_recordatorios
    add constraint contabilidad_credito_recordatorios_unico
    unique (purchase_invoice_id, enviado_el);

  comment on table public.contabilidad_credito_recordatorios is
    'Log de avisos Telegram de vencimiento de crédito. Unique por factura y día civil Caracas: como máximo un recordatorio diario por factura.';
end
$$;

notify pgrst, 'reload schema';

commit;
