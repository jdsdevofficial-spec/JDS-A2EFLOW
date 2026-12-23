-- Optional pooled API redeem-code system. Apply in Supabase SQL Editor after the base schema.
-- API keys remain in Vercel environment variables named api1, api2, ... and are never stored here.

create table if not exists public.redeem_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  code_hint text not null,
  api_slot text not null check (api_slot ~* '^api[0-9]+$'),
  gateway text not null check (gateway in ('cheapdev', 'a2e')),
  unit text not null check (unit in ('usd', 'credits')),
  budget numeric(14,4) not null check (budget > 0),
  note text not null default '',
  issued_by uuid not null references auth.users(id),
  redeemed_by uuid references auth.users(id),
  redeemed_by_email text,
  redeemed_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.redeem_codes add column if not exists code_ciphertext text;

create index if not exists redeem_codes_created_idx on public.redeem_codes (created_at desc);

create table if not exists public.redeem_grants (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code_id uuid not null unique references public.redeem_codes(id),
  api_slot text not null check (api_slot ~* '^api[0-9]+$'),
  gateway text not null check (gateway in ('cheapdev', 'a2e')),
  unit text not null check (unit in ('usd', 'credits')),
  budget numeric(14,4) not null check (budget > 0),
  remaining numeric(14,4) not null check (remaining >= 0),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.redeem_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  code_id uuid not null references public.redeem_codes(id),
  amount numeric(14,4) not null check (amount >= 0),
  unit text not null check (unit in ('usd', 'credits')),
  endpoint text not null,
  status text not null default 'reserved' check (status in ('reserved', 'charged', 'refunded')),
  created_at timestamptz not null default now(),
  settled_at timestamptz
);

create index if not exists redeem_usage_user_created_idx on public.redeem_usage (user_id, created_at desc);

revoke all on public.redeem_codes, public.redeem_grants, public.redeem_usage from anon, authenticated, public;
grant all on public.redeem_codes, public.redeem_grants, public.redeem_usage to service_role;
alter table public.redeem_codes enable row level security;
alter table public.redeem_grants enable row level security;
alter table public.redeem_usage enable row level security;

create or replace function public.redeem_access_code(p_code_hash text, p_user_id uuid, p_user_email text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c public.redeem_codes%rowtype;
  current_grant public.redeem_grants%rowtype;
begin
  select * into current_grant from public.redeem_grants where user_id = p_user_id for update;
  if found and current_grant.active and current_grant.remaining > 0 then
    return jsonb_build_object('ok', false, 'error', 'An active redeem-code balance is already attached to this account.');
  end if;
  if found then delete from public.redeem_grants where user_id = p_user_id; end if;

  select * into c from public.redeem_codes where code_hash = p_code_hash for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'That redeem code was not found.'); end if;
  if c.revoked_at is not null then return jsonb_build_object('ok', false, 'error', 'That redeem code has been revoked.'); end if;
  if c.redeemed_at is not null then return jsonb_build_object('ok', false, 'error', 'That redeem code has already been used.'); end if;

  insert into public.redeem_grants (user_id, code_id, api_slot, gateway, unit, budget, remaining)
  values (p_user_id, c.id, c.api_slot, c.gateway, c.unit, c.budget, c.budget);
  update public.redeem_codes set redeemed_by = p_user_id, redeemed_by_email = p_user_email, redeemed_at = now() where id = c.id;
  return jsonb_build_object('ok', true, 'grant', jsonb_build_object('apiSlot', c.api_slot, 'gateway', c.gateway, 'unit', c.unit, 'budget', c.budget, 'remaining', c.budget));
end;
$$;

create or replace function public.reserve_redeem_usage(p_user_id uuid, p_amount numeric, p_unit text, p_endpoint text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  g public.redeem_grants%rowtype;
  usage_id uuid;
begin
  if p_amount is null or p_amount <= 0 then return jsonb_build_object('ok', false, 'error', 'Invalid usage estimate.'); end if;
  select * into g from public.redeem_grants where user_id = p_user_id and active for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'No active redeem-code balance is attached to this account.'); end if;
  if g.unit <> p_unit then return jsonb_build_object('ok', false, 'error', 'The request price unit does not match this redeem code.'); end if;
  if g.remaining + 0.000001 < p_amount then return jsonb_build_object('ok', false, 'error', 'This request exceeds the remaining redeem-code balance.', 'remaining', g.remaining); end if;
  update public.redeem_grants set remaining = greatest(0, remaining - p_amount), updated_at = now() where user_id = p_user_id;
  insert into public.redeem_usage (user_id, code_id, amount, unit, endpoint)
  values (p_user_id, g.code_id, p_amount, p_unit, p_endpoint) returning id into usage_id;
  return jsonb_build_object('ok', true, 'usageId', usage_id, 'remaining', greatest(0, g.remaining - p_amount));
end;
$$;

create or replace function public.revoke_redeem_code(p_code_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c public.redeem_codes%rowtype;
begin
  select * into c from public.redeem_codes where id = p_code_id for update;
  if not found or c.revoked_at is not null then return false; end if;
  update public.redeem_codes set revoked_at = now() where id = c.id;
  update public.redeem_grants set active = false, updated_at = now() where code_id = c.id;
  return true;
end;
$$;

create or replace function public.settle_redeem_usage(p_usage_id uuid, p_refund boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  u public.redeem_usage%rowtype;
begin
  select * into u from public.redeem_usage where id = p_usage_id for update;
  if not found or u.status <> 'reserved' then return; end if;
  if p_refund then
    update public.redeem_grants set remaining = least(budget, remaining + u.amount), updated_at = now() where user_id = u.user_id;
    update public.redeem_usage set status = 'refunded', settled_at = now() where id = u.id;
  else
    update public.redeem_usage set status = 'charged', settled_at = now() where id = u.id;
  end if;
end;
$$;

revoke all on function public.redeem_access_code(text, uuid, text) from public, anon, authenticated;
revoke all on function public.reserve_redeem_usage(uuid, numeric, text, text) from public, anon, authenticated;
revoke all on function public.revoke_redeem_code(uuid) from public, anon, authenticated;
revoke all on function public.settle_redeem_usage(uuid, boolean) from public, anon, authenticated;
grant execute on function public.redeem_access_code(text, uuid, text) to service_role;
grant execute on function public.reserve_redeem_usage(uuid, numeric, text, text) to service_role;
grant execute on function public.revoke_redeem_code(uuid) to service_role;
grant execute on function public.settle_redeem_usage(uuid, boolean) to service_role;
