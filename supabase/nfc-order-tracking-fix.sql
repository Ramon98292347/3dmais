-- Faz o acompanhamento público retornar também o NFC vinculado ao pedido.
-- Execute este arquivo uma vez no SQL Editor do Supabase.

begin;

drop function if exists public.get_public_order_tracking(text);

create function public.get_public_order_tracking(p_tracking_code text)
returns table (
  tracking_code text,
  created_at timestamptz,
  status text,
  shipping_tracking_code text,
  customer_name text,
  city text,
  state text,
  items jsonb,
  subtotal numeric,
  nfc_public_code text
)
language sql stable security definer set search_path = ''
as $$
  select
    o.tracking_code,
    o.created_at,
    o.status,
    o.shipping_tracking_code,
    split_part(coalesce(o.customer ->> 'name', 'Cliente'), ' ', 1),
    o.customer ->> 'city',
    o.customer ->> 'state',
    o.items,
    o.subtotal,
    (
      select p.codigo_publico
      from public.nfc_paginas p
      where p.pedido_id = o.order_id
        and p.status <> 'bloqueado'
      order by p.criado_em desc
      limit 1
    )
  from public.catalog_orders o
  where upper(o.tracking_code) = upper(trim(p_tracking_code))
  limit 1;
$$;

revoke all on function public.get_public_order_tracking(text) from public;
grant execute on function public.get_public_order_tracking(text) to anon, authenticated, service_role;

commit;
