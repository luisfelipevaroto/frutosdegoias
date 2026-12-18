begin;
-- Only the service role may bind a tenant to an external merchant.
create table if not exists public.ifood_vinculos (
  empresa_id uuid primary key references public.empresas(id) on delete cascade,
  merchant_id uuid not null unique,
  atualizado_em timestamptz not null default now()
);
alter table public.ifood_vinculos enable row level security;
revoke all on table public.ifood_vinculos from public, anon, authenticated;
grant select, insert, update, delete on table public.ifood_vinculos to service_role;
commit;
