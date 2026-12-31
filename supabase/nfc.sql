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
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  ativado_em timestamptz
);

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

create or replace function public.admin_create_nfc_page(
  p_produto_slug text default null,
  p_nome_exibicao text default ''
)
returns table (id uuid, codigo_publico text, codigo_edicao text, url_publica text)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  novo_codigo text;
  novo_edicao text;
  nova_pagina uuid;
begin
  if not public.is_catalog_admin() then
    raise exception 'Administrator access required';
  end if;

  loop
    novo_codigo := public.nfc_codigo(8);
    exit when not exists (select 1 from public.nfc_paginas where nfc_paginas.codigo_publico = novo_codigo);
  end loop;
  novo_edicao := public.nfc_codigo(12);

  insert into public.nfc_paginas (codigo_publico, produto_slug, nome_exibicao, status, ativado_em, codigo_edicao_hash)
  values (novo_codigo, nullif(trim(p_produto_slug), ''), coalesce(nullif(trim(p_nome_exibicao), ''), 'Minha surpresa'), 'ativo', now(), extensions.crypt(novo_edicao, extensions.gen_salt('bf')))
  returning nfc_paginas.id into nova_pagina;

  return query
    select nfc_paginas.id, nfc_paginas.codigo_publico, novo_edicao,
      '/p/' || nfc_paginas.codigo_publico
    from public.nfc_paginas where nfc_paginas.id = nova_pagina;
end;
$$;

create or replace function public.nfc_get_editor_page(p_codigo_publico text, p_codigo_edicao text)
returns table (id uuid, codigo_publico text, produto_slug text, nome_exibicao text, mensagem text, foto_capa_url text, video_url text, status text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.codigo_publico, p.produto_slug, p.nome_exibicao, p.mensagem, p.foto_capa_url, p.video_url, p.status
  from public.nfc_paginas p
  where p.codigo_publico = upper(trim(p_codigo_publico))
    and p.status <> 'bloqueado'
    and p.codigo_edicao_hash = extensions.crypt(trim(p_codigo_edicao), p.codigo_edicao_hash)
  limit 1;
$$;

create or replace function public.nfc_get_editor_media(p_codigo_publico text, p_codigo_edicao text)
returns table (tipo text, url_s3 text, ordem integer)
language sql stable security definer set search_path = ''
as $$
  select m.tipo, m.url_s3, m.ordem
  from public.nfc_midias m
  join public.nfc_paginas p on p.id = m.pagina_id
  where p.codigo_publico = upper(trim(p_codigo_publico))
    and p.status <> 'bloqueado'
    and p.codigo_edicao_hash = extensions.crypt(trim(p_codigo_edicao), p.codigo_edicao_hash)
  order by m.ordem asc, m.criado_em asc;
$$;

create or replace function public.nfc_get_public_page(p_codigo_publico text)
returns table (id uuid, codigo_publico text, produto_slug text, nome_exibicao text, mensagem text, foto_capa_url text, video_url text, status text)
language plpgsql volatile security definer set search_path = ''
as $$
begin
  return query
    select p.id, p.codigo_publico, p.produto_slug, p.nome_exibicao, p.mensagem, p.foto_capa_url, p.video_url, p.status
    from public.nfc_paginas p
    where p.codigo_publico = upper(trim(p_codigo_publico)) and p.status = 'ativo'
    limit 1;
  insert into public.nfc_acessos (pagina_id, user_agent_resumido)
    select p.id, 'browser' from public.nfc_paginas p
    where p.codigo_publico = upper(trim(p_codigo_publico)) and p.status = 'ativo';
end;
$$;

create or replace function public.nfc_get_public_media(p_codigo_publico text)
returns table (tipo text, url_s3 text, ordem integer)
language sql stable security definer set search_path = ''
as $$
  select m.tipo, m.url_s3, m.ordem
  from public.nfc_midias m
  join public.nfc_paginas p on p.id = m.pagina_id
  where p.codigo_publico = upper(trim(p_codigo_publico)) and p.status = 'ativo'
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
declare pagina_id uuid;
begin
  if p_tipo not in ('foto', 'video') then raise exception 'Invalid media type'; end if;
  select p.id into pagina_id from public.nfc_paginas p
  where p.codigo_publico = upper(trim(p_codigo_publico))
    and p.status <> 'bloqueado'
    and p.codigo_edicao_hash = extensions.crypt(trim(p_codigo_edicao), p.codigo_edicao_hash);
  if pagina_id is null then return false; end if;
  insert into public.nfc_midias (pagina_id, tipo, url_s3, tamanho_bytes, ordem)
  values (pagina_id, p_tipo, left(trim(p_url_s3), 2000), p_tamanho_bytes, greatest(p_ordem, 0));
  return true;
end;
$$;

create or replace function public.nfc_update_page(
  p_codigo_publico text,
  p_codigo_edicao text,
  p_nome_exibicao text,
  p_mensagem text,
  p_foto_capa_url text default null,
  p_video_url text default null,
  p_status text default 'ativo'
)
returns boolean language plpgsql volatile security definer set search_path = ''
as $$
declare
  pagina_id uuid;
begin
  if p_status not in ('rascunho', 'ativo') then
    raise exception 'Invalid NFC status';
  end if;
  select p.id into pagina_id from public.nfc_paginas p
  where p.codigo_publico = upper(trim(p_codigo_publico))
    and p.status <> 'bloqueado'
    and p.codigo_edicao_hash = extensions.crypt(trim(p_codigo_edicao), p.codigo_edicao_hash);
  if pagina_id is null then return false; end if;

  update public.nfc_paginas set
    nome_exibicao = left(trim(p_nome_exibicao), 120),
    mensagem = left(p_mensagem, 5000),
    foto_capa_url = nullif(trim(p_foto_capa_url), ''),
    video_url = nullif(trim(p_video_url), ''),
    status = p_status,
    atualizado_em = now(),
    ativado_em = case when p_status = 'ativo' and ativado_em is null then now() else ativado_em end
  where id = pagina_id;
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

revoke all on function public.nfc_codigo(integer), public.admin_create_nfc_page(text, text), public.nfc_get_editor_page(text, text), public.nfc_update_page(text, text, text, text, text, text, text), public.nfc_reset_edit_code(uuid) from public;
grant execute on function public.admin_create_nfc_page(text, text), public.nfc_reset_edit_code(uuid), public.admin_publish_nfc_page(uuid), public.admin_delete_nfc_page(uuid) to authenticated, service_role;
grant execute on function public.nfc_get_editor_page(text, text), public.nfc_get_editor_media(text, text), public.nfc_get_public_page(text), public.nfc_get_public_media(text), public.nfc_add_media(text, text, text, text, bigint, integer), public.nfc_update_page(text, text, text, text, text, text, text) to anon, authenticated, service_role;

commit;
