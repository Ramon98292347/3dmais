-- Sistema de páginas NFC personalizadas.
-- O checkout e o webhook de pedidos não são alterados por este módulo.

begin;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.nfc_paginas (
  id uuid primary key default gen_random_uuid(),
  codigo_publico text not null unique,
  produto_slug text,
  nome_exibicao text not null default '',
  mensagem text not null default '',
  foto_capa_url text,
  video_url text,
  status text not null default 'rascunho' check (status in ('rascunho', 'ativo', 'bloqueado')),
  codigo_edicao_hash text not null,
  pedido_id uuid,
  midia_privada boolean not null default false,
  midia_senha_hash text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  ativado_em timestamptz
);

alter table public.nfc_paginas add column if not exists midia_privada boolean not null default false;
alter table public.nfc_paginas add column if not exists midia_senha_hash text;

create table if not exists public.nfc_midias (
  id uuid primary key default gen_random_uuid(),
  pagina_id uuid not null references public.nfc_paginas(id) on delete cascade,
  tipo text not null check (tipo in ('foto', 'video')),
  url_s3 text not null,
  tamanho_bytes bigint,
  ordem integer not null default 0,
  criado_em timestamptz not null default now()
);

create table if not exists public.nfc_acessos (
  id uuid primary key default gen_random_uuid(),
  pagina_id uuid not null references public.nfc_paginas(id) on delete cascade,
  acessado_em timestamptz not null default now(),
  user_agent_resumido text
);

create index if not exists nfc_paginas_codigo_publico_idx on public.nfc_paginas(codigo_publico);
create unique index if not exists nfc_paginas_pedido_id_idx on public.nfc_paginas(pedido_id) where pedido_id is not null;
create index if not exists nfc_midias_pagina_idx on public.nfc_midias(pagina_id, ordem);
create index if not exists nfc_acessos_pagina_idx on public.nfc_acessos(pagina_id, acessado_em desc);

alter table public.nfc_paginas enable row level security;
alter table public.nfc_midias enable row level security;
alter table public.nfc_acessos enable row level security;
revoke all on table public.nfc_paginas, public.nfc_midias, public.nfc_acessos from anon, authenticated;
grant all on table public.nfc_paginas, public.nfc_midias, public.nfc_acessos to service_role;
grant select on table public.nfc_paginas to authenticated;

drop policy if exists nfc_paginas_admin_read on public.nfc_paginas;
create policy nfc_paginas_admin_read on public.nfc_paginas
  for select to authenticated
  using ((select public.is_catalog_admin()));

create or replace function public.nfc_codigo(tamanho integer default 8)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare
  alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  resultado text := '';
  i integer;
begin
  for i in 1..tamanho loop
    resultado := resultado || substr(alfabeto, 1 + floor(random() * length(alfabeto))::integer, 1);
  end loop;
  return resultado;
end;
$$;

drop function if exists public.admin_create_nfc_page(text, text);

create or replace function public.admin_create_nfc_page(
  p_produto_slug text default null,
  p_nome_exibicao text default '',
  p_pedido_id uuid default null
)
returns table (id uuid, codigo_publico text, codigo_edicao text, url_publica text)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  novo_codigo text;
  novo_edicao text;
  nova_pagina uuid;
  pedido_tracking_code text;
begin
  if not public.is_catalog_admin() then
    raise exception 'Administrator access required';
  end if;

  if p_pedido_id is not null and exists (select 1 from public.nfc_paginas where pedido_id = p_pedido_id) then
    raise exception 'This order already has an NFC page';
  end if;

  if p_pedido_id is not null then
    select tracking_code into pedido_tracking_code from public.catalog_orders where order_id = p_pedido_id;
    if pedido_tracking_code is null then raise exception 'Order not found'; end if;
  end if;

  loop
    novo_codigo := public.nfc_codigo(8);
    exit when not exists (select 1 from public.nfc_paginas where nfc_paginas.codigo_publico = novo_codigo);
  end loop;
  novo_edicao := coalesce('#' || pedido_tracking_code, public.nfc_codigo(12));

  insert into public.nfc_paginas (codigo_publico, produto_slug, nome_exibicao, status, ativado_em, codigo_edicao_hash, pedido_id)
  values (novo_codigo, nullif(trim(p_produto_slug), ''), coalesce(nullif(trim(p_nome_exibicao), ''), 'Minha surpresa'), 'ativo', now(), extensions.crypt(novo_edicao, extensions.gen_salt('bf')), p_pedido_id)
  returning nfc_paginas.id into nova_pagina;

  return query
    select nfc_paginas.id, nfc_paginas.codigo_publico, novo_edicao,
      '/p/' || nfc_paginas.codigo_publico
    from public.nfc_paginas where nfc_paginas.id = nova_pagina;
end;
$$;

create or replace function public.admin_detach_nfc_page_from_order(p_order_id uuid)
returns boolean language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.is_catalog_admin() then raise exception 'Administrator access required'; end if;
  update public.nfc_paginas set pedido_id = null, atualizado_em = now() where pedido_id = p_order_id;
  return found;
end;
$$;

update public.nfc_paginas p
set codigo_edicao_hash = extensions.crypt('#' || o.tracking_code, extensions.gen_salt('bf')), atualizado_em = now()
from public.catalog_orders o
where p.pedido_id = o.order_id
  and o.tracking_code is not null;

drop function if exists public.get_public_order_tracking(text);
create or replace function public.get_public_order_tracking(p_tracking_code text)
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
  select o.tracking_code, o.created_at, o.status, o.shipping_tracking_code,
    split_part(coalesce(o.customer ->> 'name', 'Cliente'), ' ', 1),
    o.customer ->> 'city', o.customer ->> 'state', o.items, o.subtotal,
    nfc.codigo_publico
  from public.catalog_orders o
  left join lateral (
    select p.codigo_publico
    from public.nfc_paginas p
    where p.pedido_id = o.order_id
      and p.status <> 'bloqueado'
    order by p.criado_em desc
    limit 1
  ) nfc on true
  where upper(o.tracking_code) = upper(trim(p_tracking_code))
  limit 1;
$$;

drop function if exists public.nfc_get_editor_page(text, text);
create or replace function public.nfc_get_editor_page(p_codigo_publico text, p_codigo_edicao text)
returns table (id uuid, codigo_publico text, produto_slug text, nome_exibicao text, mensagem text, foto_capa_url text, video_url text, status text, pedido_id uuid, midia_privada boolean)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.codigo_publico, p.produto_slug, p.nome_exibicao, p.mensagem, p.foto_capa_url, p.video_url, p.status, p.pedido_id, p.midia_privada
  from public.nfc_paginas p
  where p.codigo_publico = upper(trim(p_codigo_publico))
    and p.status <> 'bloqueado'
    and p.codigo_edicao_hash = extensions.crypt(trim(p_codigo_edicao), p.codigo_edicao_hash)
  limit 1;
$$;

drop function if exists public.nfc_get_editor_media(text, text);
create or replace function public.nfc_get_editor_media(p_codigo_publico text, p_codigo_edicao text)
returns table (id uuid, tipo text, url_s3 text, ordem integer, tamanho_bytes bigint)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.tipo, m.url_s3, m.ordem, m.tamanho_bytes
  from public.nfc_midias m
  join public.nfc_paginas p on p.id = m.pagina_id
  where p.codigo_publico = upper(trim(p_codigo_publico))
    and p.status <> 'bloqueado'
    and p.codigo_edicao_hash = extensions.crypt(trim(p_codigo_edicao), p.codigo_edicao_hash)
  order by m.ordem asc, m.criado_em asc;
$$;

drop function if exists public.nfc_get_public_page(text);
create or replace function public.nfc_get_public_page(p_codigo_publico text)
returns table (id uuid, codigo_publico text, produto_slug text, nome_exibicao text, mensagem text, foto_capa_url text, video_url text, status text, pedido_id uuid, midia_privada boolean)
language plpgsql volatile security definer set search_path = ''
as $$
begin
  return query
    select p.id, p.codigo_publico, p.produto_slug, p.nome_exibicao, p.mensagem, p.foto_capa_url, p.video_url, p.status, p.pedido_id, p.midia_privada
    from public.nfc_paginas p
    where p.codigo_publico = upper(trim(p_codigo_publico)) and p.status = 'ativo'
    limit 1;
  insert into public.nfc_acessos (pagina_id, user_agent_resumido)
    select p.id, 'browser' from public.nfc_paginas p
    where p.codigo_publico = upper(trim(p_codigo_publico)) and p.status = 'ativo';
end;
$$;

drop function if exists public.nfc_get_public_media(text);
create or replace function public.nfc_get_public_media(p_codigo_publico text)
returns table (id uuid, tipo text, url_s3 text, ordem integer, tamanho_bytes bigint)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.tipo, m.url_s3, m.ordem, m.tamanho_bytes
  from public.nfc_midias m
  join public.nfc_paginas p on p.id = m.pagina_id
  where p.codigo_publico = upper(trim(p_codigo_publico)) and p.status = 'ativo' and not p.midia_privada
  order by m.ordem asc, m.criado_em asc;
$$;

drop function if exists public.nfc_get_private_media(text, text);
drop function if exists public.nfc_validate_private_media(text, text);
create function public.nfc_validate_private_media(p_codigo_publico text, p_senha text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.nfc_paginas p
    where p.codigo_publico = upper(trim(p_codigo_publico))
      and p.status = 'ativo'
      and p.midia_privada
      and p.midia_senha_hash is not null
      and p.midia_senha_hash = extensions.crypt(trim(p_senha), p.midia_senha_hash)
  );
$$;

create function public.nfc_get_private_media(p_codigo_publico text, p_senha text)
returns table (id uuid, tipo text, url_s3 text, ordem integer, tamanho_bytes bigint)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.tipo, m.url_s3, m.ordem, m.tamanho_bytes
  from public.nfc_midias m
  join public.nfc_paginas p on p.id = m.pagina_id
  where p.codigo_publico = upper(trim(p_codigo_publico))
    and p.status = 'ativo'
    and p.midia_privada
    and p.midia_senha_hash is not null
    and p.midia_senha_hash = extensions.crypt(trim(p_senha), p.midia_senha_hash)
  order by m.ordem asc, m.criado_em asc;
$$;

create or replace function public.nfc_add_media(
  p_codigo_publico text,
  p_codigo_edicao text,
  p_tipo text,
  p_url_s3 text,
  p_tamanho_bytes bigint default null,
  p_ordem integer default 0
)
returns boolean language plpgsql volatile security definer set search_path = ''
as $$
declare v_pagina_id uuid;
begin
  if p_tipo not in ('foto', 'video') then raise exception 'Invalid media type'; end if;
  if p_tamanho_bytes is not null and p_tamanho_bytes > (case when p_tipo = 'video' then 262144000 else 10485760 end) then
    raise exception 'Media exceeds the allowed size';
  end if;
  select p.id into v_pagina_id from public.nfc_paginas p
  where p.codigo_publico = upper(trim(p_codigo_publico))
    and p.status <> 'bloqueado'
    and p.codigo_edicao_hash = extensions.crypt(trim(p_codigo_edicao), p.codigo_edicao_hash);
  if v_pagina_id is null then return false; end if;
  if p_tipo = 'foto' and (select count(*) from public.nfc_midias where nfc_midias.pagina_id = v_pagina_id and nfc_midias.tipo = 'foto') >= 5 then
    raise exception 'Maximum of 5 photos reached';
  end if;
  if p_tipo = 'video' and exists (select 1 from public.nfc_midias where nfc_midias.pagina_id = v_pagina_id and nfc_midias.tipo = 'video') then
    raise exception 'Only one video is allowed';
  end if;
  insert into public.nfc_midias (pagina_id, tipo, url_s3, tamanho_bytes, ordem)
  values (v_pagina_id, p_tipo, left(trim(p_url_s3), 2000), p_tamanho_bytes, greatest(p_ordem, 0));
  return true;
end;
$$;

create or replace function public.nfc_delete_media(p_codigo_publico text, p_codigo_edicao text, p_media_id uuid)
returns boolean language plpgsql volatile security definer set search_path = ''
as $$
declare v_pagina_id uuid; media_tipo text; media_url text;
begin
  select p.id into v_pagina_id from public.nfc_paginas p
  where p.codigo_publico = upper(trim(p_codigo_publico)) and p.status <> 'bloqueado'
    and p.codigo_edicao_hash = extensions.crypt(trim(p_codigo_edicao), p.codigo_edicao_hash);
  if v_pagina_id is null then return false; end if;
  select tipo, url_s3 into media_tipo, media_url from public.nfc_midias where id = p_media_id and nfc_midias.pagina_id = v_pagina_id;
  if media_tipo is null then return false; end if;
  delete from public.nfc_midias where id = p_media_id and nfc_midias.pagina_id = v_pagina_id;
  if media_tipo = 'video' then update public.nfc_paginas set video_url = null, atualizado_em = now() where id = v_pagina_id;
  elsif media_tipo = 'foto' then
    update public.nfc_paginas
    set foto_capa_url = case when foto_capa_url = media_url then (select url_s3 from public.nfc_midias where nfc_midias.pagina_id = v_pagina_id and tipo = 'foto' order by ordem, criado_em limit 1) else foto_capa_url end,
        atualizado_em = now()
    where id = v_pagina_id;
  end if;
  return true;
end;
$$;

create or replace function public.nfc_change_edit_code(p_codigo_publico text, p_codigo_edicao text, p_novo_codigo text)
returns boolean language plpgsql volatile security definer set search_path = ''
as $$
declare v_pagina_id uuid;
begin
  if length(trim(p_novo_codigo)) < 6 or length(trim(p_novo_codigo)) > 16 then raise exception 'Invalid new edit code'; end if;
  select p.id into v_pagina_id from public.nfc_paginas p
  where p.codigo_publico = upper(trim(p_codigo_publico)) and p.status <> 'bloqueado'
    and p.codigo_edicao_hash = extensions.crypt(trim(p_codigo_edicao), p.codigo_edicao_hash);
  if v_pagina_id is null then return false; end if;
  update public.nfc_paginas set codigo_edicao_hash = extensions.crypt(trim(p_novo_codigo), extensions.gen_salt('bf')), atualizado_em = now() where id = v_pagina_id;
  return true;
end;
$$;

drop function if exists public.nfc_update_page(text, text, text, text, text, text, text);
drop function if exists public.nfc_update_page(text, text, text, text, text, text, text, boolean, text);
create function public.nfc_update_page(
  p_codigo_publico text,
  p_codigo_edicao text,
  p_nome_exibicao text,
  p_mensagem text,
  p_foto_capa_url text default null,
  p_video_url text default null,
  p_status text default 'ativo',
  p_midia_privada boolean default false,
  p_midia_senha text default null
)
returns boolean language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_pagina_id uuid;
begin
  if p_status not in ('rascunho', 'ativo') then
    raise exception 'Invalid NFC status';
  end if;
  select p.id into v_pagina_id from public.nfc_paginas p
  where p.codigo_publico = upper(trim(p_codigo_publico))
    and p.status <> 'bloqueado'
    and p.codigo_edicao_hash = extensions.crypt(trim(p_codigo_edicao), p.codigo_edicao_hash);
  if v_pagina_id is null then return false; end if;

  if p_midia_privada and nullif(trim(p_midia_senha), '') is null and not exists (select 1 from public.nfc_paginas where id = v_pagina_id and midia_senha_hash is not null) then
    raise exception 'A senha da mídia é obrigatória';
  end if;

  update public.nfc_paginas set
    nome_exibicao = left(trim(p_nome_exibicao), 120),
    mensagem = left(p_mensagem, 5000),
    foto_capa_url = nullif(trim(p_foto_capa_url), ''),
    video_url = nullif(trim(p_video_url), ''),
    midia_privada = p_midia_privada,
    midia_senha_hash = case
      when not p_midia_privada then null
      when nullif(trim(p_midia_senha), '') is not null then extensions.crypt(trim(p_midia_senha), extensions.gen_salt('bf'))
      else midia_senha_hash
    end,
    status = p_status,
    atualizado_em = now(),
    ativado_em = case when p_status = 'ativo' and ativado_em is null then now() else ativado_em end
    where id = v_pagina_id;
  return true;
end;
$$;

create or replace function public.nfc_reset_edit_code(p_page_id uuid)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare novo_codigo text;
begin
  if not public.is_catalog_admin() then raise exception 'Administrator access required'; end if;
  novo_codigo := public.nfc_codigo(12);
  update public.nfc_paginas set codigo_edicao_hash = extensions.crypt(novo_codigo, extensions.gen_salt('bf')), atualizado_em = now() where id = p_page_id;
  return novo_codigo;
end;
$$;

create or replace function public.admin_publish_nfc_page(p_page_id uuid)
returns boolean language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.is_catalog_admin() then raise exception 'Administrator access required'; end if;
  update public.nfc_paginas
  set status = 'ativo', ativado_em = coalesce(ativado_em, now()), atualizado_em = now()
  where id = p_page_id;
  return found;
end;
$$;

create or replace function public.admin_delete_nfc_page(p_page_id uuid)
returns boolean language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.is_catalog_admin() then raise exception 'Administrator access required'; end if;
  delete from public.nfc_paginas where id = p_page_id;
  return found;
end;
$$;

revoke all on function public.nfc_codigo(integer), public.admin_create_nfc_page(text, text, uuid), public.admin_detach_nfc_page_from_order(uuid), public.nfc_get_editor_page(text, text), public.nfc_update_page(text, text, text, text, text, text, text, boolean, text), public.nfc_reset_edit_code(uuid) from public;
grant execute on function public.admin_create_nfc_page(text, text, uuid), public.admin_detach_nfc_page_from_order(uuid), public.nfc_reset_edit_code(uuid), public.admin_publish_nfc_page(uuid), public.admin_delete_nfc_page(uuid) to authenticated, service_role;
grant execute on function public.nfc_get_editor_page(text, text), public.nfc_get_editor_media(text, text), public.nfc_get_public_page(text), public.nfc_get_public_media(text), public.nfc_validate_private_media(text, text), public.nfc_get_private_media(text, text), public.nfc_add_media(text, text, text, text, bigint, integer), public.nfc_update_page(text, text, text, text, text, text, text, boolean, text) to anon, authenticated, service_role;
grant execute on function public.nfc_delete_media(text, text, uuid), public.nfc_change_edit_code(text, text, text) to anon, authenticated, service_role;
grant execute on function public.get_public_order_tracking(text) to anon, authenticated, service_role;

commit;
