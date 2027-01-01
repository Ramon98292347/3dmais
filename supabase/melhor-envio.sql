create table if not exists public.integration_tokens (
  provider text primary key,
  access_token text not null,
  refresh_token text,
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);

revoke all on table public.integration_tokens from anon, authenticated;
grant all on table public.integration_tokens to service_role;
