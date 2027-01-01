-- Migração rápida para instalações que ainda não reconhecem o status Pago.
-- Execute no SQL Editor depois de orders.sql e inventory.sql.

begin;

alter table public.catalog_orders drop constraint if exists catalog_orders_status_check;
alter table public.catalog_orders add constraint catalog_orders_status_check
  check (status in ('received', 'paid', 'processing', 'ready', 'shipped', 'completed', 'cancelled'));

create or replace function public.set_catalog_order_status(
  p_order_id uuid,
  p_status text
)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  current_status text;
  order_items jsonb;
  item jsonb;
  item_product_id uuid;
  item_quantity integer;
  product_name text;
  current_quantity integer;
  stock_is_tracked boolean;
  should_move_stock boolean;
  movement_reason text;
  quantity_delta integer;
begin
  if not public.is_catalog_admin() then raise exception 'Administrator access required'; end if;
  if p_status not in ('received', 'paid', 'processing', 'ready', 'shipped', 'completed', 'cancelled') then
    raise exception 'Invalid order status';
  end if;

  select o.status, o.items into current_status, order_items
  from public.catalog_orders o where o.order_id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if current_status = p_status then return p_status; end if;

  if current_status = 'received' and p_status = 'paid' then
    movement_reason := null; quantity_delta := 0;
  elsif current_status in ('received', 'paid') and p_status = 'processing' then
    movement_reason := 'order_started'; quantity_delta := -1;
  elsif current_status in ('processing', 'ready') and p_status = 'cancelled' then
    movement_reason := 'order_cancelled'; quantity_delta := 1;
  elsif (current_status = 'processing' and p_status in ('ready', 'shipped'))
     or (current_status = 'ready' and p_status in ('shipped', 'completed'))
     or (current_status = 'shipped' and p_status = 'completed')
     or (current_status in ('received', 'paid') and p_status = 'cancelled') then
    movement_reason := null; quantity_delta := 0;
  else
    raise exception 'Invalid order status transition from % to %', current_status, p_status;
  end if;

  if quantity_delta <> 0 then
    for item in select value from jsonb_array_elements(order_items) loop
      item_product_id := (item ->> 'productId')::uuid;
      item_quantity := (item ->> 'quantity')::integer;
      select p.name, p.stock_quantity, p.track_stock
        into product_name, current_quantity, stock_is_tracked
        from public.products p where p.id = item_product_id for update;
      if not found then raise exception 'Product from order was not found'; end if;
      should_move_stock := stock_is_tracked;
      if quantity_delta > 0 then
        select exists (
          select 1 from public.catalog_inventory_movements m
          where m.order_id = p_order_id and m.product_id = item_product_id
            and m.reason = 'order_started'
        ) into should_move_stock;
      end if;
      if should_move_stock then
        if quantity_delta < 0 and current_quantity < item_quantity then
          raise exception 'Not enough stock for product %', product_name;
        end if;
        update public.products set stock_quantity = current_quantity + (quantity_delta * item_quantity)
        where id = item_product_id;
        insert into public.catalog_inventory_movements
          (product_id, product_name, order_id, quantity_change, reason, created_by)
        values (item_product_id, product_name, p_order_id,
          quantity_delta * item_quantity, movement_reason, auth.uid());
      end if;
    end loop;
  end if;

  update public.catalog_orders set status = p_status where order_id = p_order_id;
  return p_status;
end;
$$;

revoke all on function public.set_catalog_order_status(uuid, text) from public, anon;
grant execute on function public.set_catalog_order_status(uuid, text) to authenticated, service_role;

commit;
