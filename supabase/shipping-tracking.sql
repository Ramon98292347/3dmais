-- Código de rastreio da transportadora. Execute depois de supabase/orders.sql.
begin;

alter table public.catalog_orders
  add column if not exists shipping_tracking_code text;

create or replace function public.set_catalog_order_shipping_tracking(
  p_order_id uuid,
  p_tracking_code text
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not public.is_catalog_admin() then
    raise exception 'Administrator access required';
  end if;
  update public.catalog_orders
  set shipping_tracking_code = nullif(left(btrim(coalesce(p_tracking_code, '')), 80), '')
  where order_id = p_order_id;
  return found;
end;
$$;

revoke all on function public.set_catalog_order_shipping_tracking(uuid, text) from public, anon;
grant execute on function public.set_catalog_order_shipping_tracking(uuid, text) to authenticated, service_role;

commit;
