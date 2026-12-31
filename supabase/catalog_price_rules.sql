-- Execute after catalog.sql, admin.sql, orders.sql and payments.sql, before deploying the updated checkout.
-- Intentionally no bulk reclassification or price rewrite: confirm traditional individual items in the admin.
begin;
alter table public.products add column if not exists pix_bulk_eligible boolean not null default false;
alter table public.product_variants add column if not exists pix_bulk_eligible boolean not null default false;
grant select(pix_bulk_eligible) on public.products to anon, authenticated;
alter table public.catalog_orders add column if not exists checkout_method text not null default 'checkout_pro';
do $$ begin
  if not exists(select 1 from pg_constraint where conrelid='public.catalog_orders'::regclass and conname='catalog_orders_checkout_method_check') then
    alter table public.catalog_orders add constraint catalog_orders_checkout_method_check check(checkout_method in ('checkout_pro','pix'));
  end if;
end $$;
grant select, insert, update on public.catalog_orders to service_role;

-- Reuse existing validated order-recording function but serialize identical order IDs and
-- refuse any changed payload or payment method on retry. The application calculates
-- all prices from the active catalog before invoking this service-only function.
create or replace function public.record_priced_catalog_order(p_order jsonb, p_method text)
returns uuid language plpgsql volatile security definer set search_path='' as $$
declare
  order_id_value uuid := (p_order->>'orderId')::uuid;
  existing public.catalog_orders%rowtype;
begin
  if p_method not in ('checkout_pro','pix') then raise exception 'Invalid payment method'; end if;
  perform pg_advisory_xact_lock(hashtextextended(order_id_value::text, 714237));
  select * into existing from public.catalog_orders where order_id=order_id_value;
  if found then
    if existing.customer is distinct from p_order->'customer' or existing.items is distinct from p_order->'items'
       or existing.notes is distinct from coalesce(p_order->>'notes','')
       or existing.subtotal is distinct from (p_order->>'subtotal')::numeric(12,2)
       or existing.checkout_method is distinct from p_method
       or existing.payment_status <> 'pending' or existing.status='cancelled'
    then raise exception 'Order already finalized or changed'; end if;
    return order_id_value;
  end if;
  perform public.record_catalog_order(p_order);
  update public.catalog_orders set checkout_method=p_method where order_id=order_id_value;
  return order_id_value;
end $$;
revoke execute on function public.record_catalog_order(jsonb) from public,anon,authenticated;
revoke execute on function public.record_catalog_payment(uuid,text,text,text,numeric,text) from public,anon,authenticated;
revoke execute on function public.record_priced_catalog_order(jsonb,text) from public,anon,authenticated;
grant execute on function public.record_catalog_order(jsonb), public.record_catalog_payment(uuid,text,text,text,numeric,text), public.record_priced_catalog_order(jsonb,text) to service_role;
commit;
