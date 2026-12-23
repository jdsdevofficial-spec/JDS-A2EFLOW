-- SEO backlink campaign: globally unique public URLs, atomic 24-hour cooldown,
-- idempotent rewards, and a separate spendable A2E credit wallet.
create table if not exists public.seo_backlink_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  submitted_url text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reward_credits integer not null default 0 check (reward_credits >= 0),
  verification_note text,
  created_at timestamptz not null default now(),
  checked_at timestamptz
);
create unique index if not exists seo_backlink_submissions_url_uidx
  on public.seo_backlink_submissions (submitted_url);
create index if not exists seo_backlink_submissions_user_created_idx
  on public.seo_backlink_submissions (user_id, created_at desc);

create table if not exists public.seo_campaign_credit_balances (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  lifetime_earned integer not null default 0 check (lifetime_earned >= 0),
  updated_at timestamptz not null default now()
);
create table if not exists public.seo_campaign_credit_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  submission_id uuid unique references public.seo_backlink_submissions(id),
  amount integer not null,
  entry_type text not null check (entry_type in ('award','usage','refund')),
  created_at timestamptz not null default now()
);
create index if not exists seo_campaign_credit_ledger_user_created_idx on public.seo_campaign_credit_ledger(user_id, created_at desc);
create table if not exists public.seo_campaign_credit_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  amount integer not null check (amount > 0),
  endpoint text not null,
  status text not null default 'reserved' check (status in ('reserved','charged','refunded')),
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index if not exists seo_campaign_credit_usage_user_created_idx
  on public.seo_campaign_credit_usage (user_id, created_at desc);

alter table public.seo_backlink_submissions enable row level security;
alter table public.seo_campaign_credit_balances enable row level security;
alter table public.seo_campaign_credit_ledger enable row level security;
alter table public.seo_campaign_credit_usage enable row level security;
revoke all on public.seo_backlink_submissions, public.seo_campaign_credit_balances,
  public.seo_campaign_credit_ledger, public.seo_campaign_credit_usage from anon, authenticated, public;
grant all on public.seo_backlink_submissions, public.seo_campaign_credit_balances,
  public.seo_campaign_credit_ledger, public.seo_campaign_credit_usage to service_role;

create or replace function public.submit_seo_backlink(p_user_id uuid, p_url text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare existing public.seo_backlink_submissions%rowtype; created public.seo_backlink_submissions%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 721903));
  select * into existing from public.seo_backlink_submissions where submitted_url = p_url;
  if found then return jsonb_build_object('ok',false,'error','This public post URL has already been submitted.'); end if;
  select * into existing from public.seo_backlink_submissions
    where user_id = p_user_id and created_at > now() - interval '24 hours'
    order by created_at desc limit 1;
  if found then return jsonb_build_object('ok',false,'error','You can submit one backlink every 24 hours.','nextAt',existing.created_at + interval '24 hours'); end if;
  insert into public.seo_backlink_submissions(user_id,submitted_url) values(p_user_id,p_url)
    returning * into created;
  return jsonb_build_object('ok',true,'submissionId',created.id,'createdAt',created.created_at);
end $$;

create or replace function public.finish_seo_backlink(p_submission_id uuid, p_approved boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.seo_backlink_submissions%rowtype; amount integer := 50;
begin
  select * into s from public.seo_backlink_submissions where id=p_submission_id for update;
  if not found then return jsonb_build_object('ok',false,'error','Submission not found.'); end if;
  if s.status <> 'pending' then return jsonb_build_object('ok',false,'error','Submission was already checked.'); end if;
  if p_approved then
    insert into public.seo_campaign_credit_balances(user_id,balance,lifetime_earned)
      values(s.user_id,amount,amount)
      on conflict(user_id) do update set balance=public.seo_campaign_credit_balances.balance+amount,
        lifetime_earned=public.seo_campaign_credit_balances.lifetime_earned+amount,updated_at=now();
    insert into public.seo_campaign_credit_ledger(user_id,submission_id,amount,entry_type)
      values(s.user_id,s.id,amount,'award');
    update public.seo_backlink_submissions set status='approved',reward_credits=amount,
      verification_note=p_note,checked_at=now() where id=s.id;
    return jsonb_build_object('ok',true,'status','approved','credits',amount);
  end if;
  update public.seo_backlink_submissions set status='rejected',verification_note=p_note,
    checked_at=now() where id=s.id;
  return jsonb_build_object('ok',true,'status','rejected','credits',0);
end $$;

create or replace function public.reserve_seo_campaign_usage(p_user_id uuid,p_amount integer,p_endpoint text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.seo_campaign_credit_balances%rowtype; usage_id uuid;
begin
  if p_amount is null or p_amount < 1 then return jsonb_build_object('ok',false,'error','Invalid usage estimate.'); end if;
  select * into b from public.seo_campaign_credit_balances where user_id=p_user_id for update;
  if not found or b.balance < p_amount then return jsonb_build_object('ok',false,'error','Insufficient campaign credits.'); end if;
  update public.seo_campaign_credit_balances set balance=balance-p_amount,updated_at=now() where user_id=p_user_id;
  insert into public.seo_campaign_credit_usage(user_id,amount,endpoint) values(p_user_id,p_amount,p_endpoint) returning id into usage_id;
  insert into public.seo_campaign_credit_ledger(user_id,amount,entry_type) values(p_user_id,-p_amount,'usage');
  return jsonb_build_object('ok',true,'usageId',usage_id,'remaining',b.balance-p_amount);
end $$;

create or replace function public.settle_seo_campaign_usage(p_usage_id uuid,p_refund boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare u public.seo_campaign_credit_usage%rowtype;
begin
  select * into u from public.seo_campaign_credit_usage where id=p_usage_id for update;
  if not found or u.status <> 'reserved' then return; end if;
  if p_refund then
    update public.seo_campaign_credit_balances set balance=balance+u.amount,updated_at=now() where user_id=u.user_id;
    insert into public.seo_campaign_credit_ledger(user_id,amount,entry_type) values(u.user_id,u.amount,'refund');
    update public.seo_campaign_credit_usage set status='refunded',settled_at=now() where id=u.id;
  else update public.seo_campaign_credit_usage set status='charged',settled_at=now() where id=u.id; end if;
end $$;

revoke all on function public.submit_seo_backlink(uuid,text) from public,anon,authenticated;
revoke all on function public.finish_seo_backlink(uuid,boolean,text) from public,anon,authenticated;
revoke all on function public.reserve_seo_campaign_usage(uuid,integer,text) from public,anon,authenticated;
revoke all on function public.settle_seo_campaign_usage(uuid,boolean) from public,anon,authenticated;
grant execute on function public.submit_seo_backlink(uuid,text) to service_role;
grant execute on function public.finish_seo_backlink(uuid,boolean,text) to service_role;
grant execute on function public.reserve_seo_campaign_usage(uuid,integer,text) to service_role;
grant execute on function public.settle_seo_campaign_usage(uuid,boolean) to service_role;
