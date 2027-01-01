-- Controle de pagamentos do catálogo.
-- Execute depois de supabase/orders.sql no SQL Editor do projeto do catálogo.

begin;

alter table public.catalog_orders
  add column if not exists payment_status text not null default 'pending',
  add column if not exists mercado_pago_payment_id text,
  add column if not exists payment_status_detail text,
  add column if not exists paid_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.catalog_orders'::regclass
      and conname = 'catalog_orders_payment_status_check'
  ) then
    alter table public.catalog_orders
      add constraint catalog_orders_payment_status_check
      check (payment_status in ('pending', 'approved', 'rejected'));
  end if;
end;
$$;

create index if not exists catalog_orders_payment_id_idx
  on public.catalog_orders (mercado_pago_payment_id)
  where mercado_pago_payment_id is not null;

create or replace function public.record_catalog_payment(
  p_order_id uuid,
  p_payment_id text,
  p_payment_status text,
  p_payment_status_detail text,
  p_amount numeric,
  p_currency text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  normalized_status text;
  order_data public.catalog_orders%rowtype;
begin
  if p_order_id is null or length(btrim(coalesce(p_payment_id, ''))) not between 1 and 120
     or p_currency <> 'BRL' or p_amount is null or p_amount < 0 then
    raise exception 'Invalid payment payload';
  end if;

  normalized_status := case
    when p_payment_status = 'approved' then 'approved'
    when p_payment_status in ('pending', 'in_process', 'in_mediation') then 'pending'
    else 'rejected'
  end;

  select * into order_data
  from public.catalog_orders
  where order_id = p_order_id
    and abs(subtotal - p_amount) <= 0.01
  for update;

  if not found then
    raise exception 'Order not found or amount does not match';
  end if;

  update public.catalog_orders
  set payment_status = normalized_status,
      mercado_pago_payment_id = p_payment_id,
      payment_status_detail = left(coalesce(p_payment_status_detail, ''), 120),
      status = case
        when normalized_status = 'approved' and status = 'received' then 'paid'
        else status
      end,
      paid_at = case when normalized_status = 'approved' then coalesce(paid_at, now()) else paid_at end
  where order_id = p_order_id;

  select * into order_data from public.catalog_orders where order_id = p_order_id;
  return jsonb_build_object(
    'order_id', order_data.order_id,
    'created_at', order_data.created_at,
    'customer', order_data.customer,
    'items', order_data.items,
    'notes', order_data.notes,
    'subtotal', order_data.subtotal,
    'status', order_data.status,
    'payment_status', order_data.payment_status,
    'payment_id', order_data.mercado_pago_payment_id,
    'payment_status_detail', order_data.payment_status_detail,
    'paid_at', order_data.paid_at
  );
end;
$$;

revoke all on function public.record_catalog_payment(uuid, text, text, text, numeric, text) from public;
grant execute on function public.record_catalog_payment(uuid, text, text, text, numeric, text)
  to anon, authenticated, service_role;

commit;
