-- Execute após nfc.sql, orders.sql e payments.sql. Não altera inventário nem pagamento.
begin;
alter table public.nfc_paginas add column if not exists privacidade text not null default 'publico' check (privacidade in ('publico','privado'));
alter table public.nfc_paginas add column if not exists senha_visualizacao_hash text;
alter table public.nfc_paginas add column if not exists dono_ativado_em timestamptz;
alter table public.nfc_paginas add column if not exists dados text not null default '';
alter table public.nfc_paginas add column if not exists versao_nfc integer not null default 1;
update public.nfc_paginas set dono_ativado_em=coalesce(ativado_em,criado_em) where versao_nfc=1 and dono_ativado_em is null;
alter table public.nfc_midias add column if not exists object_key text;
alter table public.nfc_midias add column if not exists content_type text;
create unique index if not exists nfc_media_object_unique on public.nfc_midias(object_key) where object_key is not null;

create table if not exists public.nfc_upload_reservas (
  object_key text primary key, pagina_id uuid not null references public.nfc_paginas(id) on delete cascade,
  content_type text not null, tamanho bigint not null check(tamanho between 1 and 52428800),
  expira_em timestamptz not null default now()+interval '15 minutes'
);
alter table public.nfc_upload_reservas enable row level security;
revoke all on public.nfc_upload_reservas from public, anon, authenticated;
grant all on public.nfc_upload_reservas to service_role;

create table if not exists public.nfc_auth_limites (
 pagina_id uuid not null references public.nfc_paginas(id) on delete cascade,
 escopo text not null, tentativas integer not null default 0, expira_em timestamptz not null default now()+interval '15 minutes',
 primary key(pagina_id,escopo)
);
alter table public.nfc_auth_limites enable row level security;
revoke all on public.nfc_auth_limites from public,anon,authenticated;
grant all on public.nfc_auth_limites to service_role;

-- Credenciais são hashes, não são incluídas na listagem administrativa.
revoke select on public.nfc_paginas from authenticated;
grant select(id,codigo_publico,produto_slug,nome_exibicao,status,criado_em,pedido_id,privacidade,dono_ativado_em,versao_nfc) on public.nfc_paginas to authenticated;

create or replace function public.nfc_auth_v2(p_codigo text,p_segredo text,p_escopo text)
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare p public.nfc_paginas%rowtype; l public.nfc_auth_limites%rowtype; h text; ok boolean;
begin
 if p_escopo not in ('edicao','ativacao','visualizacao') or p_segredo is null or octet_length(p_segredo)>72 then return false; end if;
 select * into p from public.nfc_paginas where codigo_publico=upper(trim(p_codigo)) and status<>'bloqueado';
 if not found then return false; end if;
 if p_escopo='ativacao' and p.dono_ativado_em is not null then return false; end if;
 if p_escopo='edicao' and p.dono_ativado_em is null then return false; end if;
 if p_escopo='visualizacao' and (p.privacidade<>'privado' or p.status<>'ativo') then return false; end if;
 insert into public.nfc_auth_limites(pagina_id,escopo) values(p.id,p_escopo) on conflict do nothing;
 select * into l from public.nfc_auth_limites where pagina_id=p.id and escopo=p_escopo for update;
 if l.expira_em<=now() then l.tentativas:=0; end if;
 if l.tentativas>=10 then return false; end if;
 h:=case when p_escopo='visualizacao' then p.senha_visualizacao_hash else p.codigo_edicao_hash end;
 ok:=h is not null and h=extensions.crypt(p_segredo,h);
 update public.nfc_auth_limites set tentativas=case when ok then 0 else l.tentativas+1 end,
 expira_em=case when ok or l.expira_em<=now() then now()+interval '15 minutes' else l.expira_em end
 where pagina_id=p.id and escopo=p_escopo;
 return coalesce(ok,false);
end $$;

create or replace function public.nfc_claim_v2(p_codigo text,p_codigo_ativacao text,p_senha text)
returns boolean language plpgsql volatile security definer set search_path='' as $$
begin
 if octet_length(p_senha) not between 8 and 72 or p_senha=p_codigo_ativacao then return false; end if;
 if not public.nfc_auth_v2(p_codigo,p_codigo_ativacao,'ativacao') then return false; end if;
 update public.nfc_paginas set codigo_edicao_hash=extensions.crypt(p_senha,extensions.gen_salt('bf',10)),dono_ativado_em=now(),atualizado_em=now()
 where codigo_publico=upper(trim(p_codigo)) and dono_ativado_em is null and status<>'bloqueado'
   and codigo_edicao_hash=extensions.crypt(p_codigo_ativacao,codigo_edicao_hash);
 return found;
end $$;

create or replace function public.admin_create_nfc_v2(p_produto_slug text,p_nome text,p_pedido_id uuid default null,p_quantidade integer default 1)
returns table(id uuid,codigo_publico text,codigo_edicao text,url_publica text)
language plpgsql volatile security definer set search_path='' as $$
declare c text; a text; i integer; n uuid;
begin
 if not public.is_catalog_admin() then raise exception 'Administrator access required'; end if;
 if p_quantidade not between 1 and 50 then raise exception 'Invalid quantity'; end if;
 if p_pedido_id is not null and not exists(select 1 from public.catalog_orders o where o.order_id=p_pedido_id) then raise exception 'Order not found'; end if;
 for i in 1..p_quantidade loop
   c:=upper(encode(extensions.gen_random_bytes(12),'hex'));a:=upper(encode(extensions.gen_random_bytes(12),'hex'));
   insert into public.nfc_paginas(codigo_publico,produto_slug,nome_exibicao,status,privacidade,codigo_edicao_hash,pedido_id,versao_nfc)
   values(c,nullif(left(trim(p_produto_slug),120),''),coalesce(nullif(left(trim(p_nome),120),''),'Minha homenagem'),'rascunho','privado',extensions.crypt(a,extensions.gen_salt('bf',10)),p_pedido_id,2)
   returning nfc_paginas.id into n;
   return query select n,c,a,'/p/'||c;
 end loop;
end $$;

-- A recuperação administrativa despublica a página e invalida a senha anterior.
-- Reemitir somente após verificar a identidade do comprador original.
create or replace function public.admin_reset_nfc_v2(p_page_id uuid)
returns text language plpgsql volatile security definer set search_path='' as $$
declare a text;
begin
 if not public.is_catalog_admin() then raise exception 'Administrator access required'; end if;
 a:=upper(encode(extensions.gen_random_bytes(12),'hex'));
 update public.nfc_paginas set codigo_edicao_hash=extensions.crypt(a,extensions.gen_salt('bf',10)),dono_ativado_em=null,status='rascunho',atualizado_em=now(),versao_nfc=2 where id=p_page_id;
 if not found then return null; end if; return a;
end $$;

create or replace function public.nfc_save_v2(p_codigo text,p_edicao text,p_nome text,p_mensagem text,p_dados text,p_privacidade text,p_senha text,p_status text)
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare p public.nfc_paginas%rowtype; h text;
begin
 if not public.nfc_auth_v2(p_codigo,p_edicao,'edicao') then return false; end if;
 if p_privacidade not in ('publico','privado') or p_status not in ('rascunho','ativo') or length(trim(p_nome))<1 then return false; end if;
 select * into p from public.nfc_paginas where codigo_publico=upper(trim(p_codigo)) for update;
 -- Mídias legadas eram públicas no armazenamento antigo; não anunciar privacidade fictícia.
 if p_privacidade='privado' and (p.foto_capa_url is not null or p.video_url is not null or exists(select 1 from public.nfc_midias m where m.pagina_id=p.id and m.object_key is null)) then
   raise exception 'LEGACY_PUBLIC_MEDIA';
 end if;
 h:=p.senha_visualizacao_hash;
 if coalesce(p_senha,'')<>'' then
   if octet_length(p_senha) not between 8 and 72 or p_senha=p_edicao then raise exception 'INVALID_VIEW_PASSWORD'; end if;
   h:=extensions.crypt(p_senha,extensions.gen_salt('bf',10));
 end if;
 if p_status='ativo' and p_privacidade='privado' and h is null then raise exception 'VIEW_PASSWORD_REQUIRED'; end if;
 update public.nfc_paginas set nome_exibicao=left(trim(p_nome),120),mensagem=left(p_mensagem,5000),dados=left(p_dados,2000),
 privacidade=p_privacidade,senha_visualizacao_hash=h,status=p_status,atualizado_em=now(),
 ativado_em=case when p_status='ativo' then coalesce(ativado_em,now()) else ativado_em end where id=p.id;
 return found;
end $$;

create table if not exists public.catalog_order_tracking (
 order_id uuid primary key references public.catalog_orders(order_id) on delete cascade,
 token_hash text not null unique, criado_em timestamptz not null default now()
);
alter table public.catalog_order_tracking enable row level security;
revoke all on public.catalog_order_tracking from public,anon,authenticated;
grant all on public.catalog_order_tracking to service_role;
create or replace function public.admin_issue_order_tracking(p_order_id uuid)
returns text language plpgsql volatile security definer set search_path='' as $$
declare t text;
begin
 if not public.is_catalog_admin() then raise exception 'Administrator access required'; end if;
 if not exists(select 1 from public.catalog_orders where order_id=p_order_id) then return null; end if;
 t:=encode(extensions.gen_random_bytes(32),'hex');
 insert into public.catalog_order_tracking(order_id,token_hash) values(p_order_id,encode(extensions.digest(t,'sha256'),'hex'))
 on conflict(order_id) do update set token_hash=excluded.token_hash,criado_em=now();
 return t;
end $$;

-- O comprador vê somente itens e andamento, nunca endereço, telefone, pagamento ID ou dados internos.
create or replace function public.public_order_tracking(p_token text)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('referencia',upper(left(o.order_id::text,8)),'criado_em',o.created_at,'status',o.status,
 'pagamento',case o.payment_status when 'approved' then 'aprovado' when 'rejected' then 'recusado' else 'pendente' end,
 'itens',(select coalesce(jsonb_agg(jsonb_build_object('nome',x->>'name','quantidade',x->'quantity')),'[]'::jsonb) from jsonb_array_elements(o.items) x),
 'nfc',(select coalesce(jsonb_agg(jsonb_build_object('codigo',p.codigo_publico,'modelo',coalesce(p.produto_slug,'Porta-canetas'),'ativado',p.dono_ativado_em is not null)),'[]'::jsonb) from public.nfc_paginas p where p.pedido_id=o.order_id and p.status<>'bloqueado'))
 from public.catalog_order_tracking t join public.catalog_orders o on o.order_id=t.order_id
 where p_token ~ '^[0-9a-f]{64}$' and t.token_hash=encode(extensions.digest(p_token,'sha256'),'hex') limit 1
$$;

-- Não permitir chamadas antigas contornarem o controle de visibilidade ou de mídia.
revoke execute on function public.nfc_get_public_page(text),public.nfc_get_public_media(text),public.nfc_get_editor_page(text,text),public.nfc_get_editor_media(text,text),public.nfc_add_media(text,text,text,text,bigint,integer),public.nfc_update_page(text,text,text,text,text,text,text) from public,anon,authenticated;
revoke execute on function public.admin_create_nfc_page(text,text),public.admin_publish_nfc_page(uuid),public.nfc_reset_edit_code(uuid) from public,anon,authenticated;
revoke all on function public.nfc_auth_v2(text,text,text),public.nfc_claim_v2(text,text,text),public.nfc_save_v2(text,text,text,text,text,text,text,text),public.public_order_tracking(text) from public,anon,authenticated;
grant execute on function public.nfc_auth_v2(text,text,text),public.nfc_claim_v2(text,text,text),public.nfc_save_v2(text,text,text,text,text,text,text,text),public.public_order_tracking(text) to service_role;
revoke all on function public.admin_create_nfc_v2(text,text,uuid,integer),public.admin_reset_nfc_v2(uuid),public.admin_issue_order_tracking(uuid) from public,anon;
grant execute on function public.admin_create_nfc_v2(text,text,uuid,integer),public.admin_reset_nfc_v2(uuid),public.admin_issue_order_tracking(uuid) to authenticated;
commit;
