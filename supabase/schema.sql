-- A2E Flow — Supabase schema.
-- Run in the Supabase SQL editor. Idempotent: safe to re-run.

-- Legacy billing tables in existing projects are intentionally left untouched.
-- New installs only need the optional cloud workflow/settings tables below.

-- ── workflows ─────────────────────────────────────────────────────────────────
-- Mirrors the app's localStorage shape: one row per saved workflow, plus one
-- reserved row for the auto-persisted "current" canvas.
create table if not exists public.workflows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  name text not null,
  data jsonb not null,
  updated_at timestamptz default now(),
  created_at timestamptz default now(),
  constraint workflows_user_name_key unique (user_id, name)
);

create index if not exists workflows_user_idx on public.workflows (user_id, updated_at desc);

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.workflows to authenticated;

alter table public.workflows enable row level security;

drop policy if exists "users own workflows" on public.workflows;
create policy "users own workflows"
  on public.workflows for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ── settings ──────────────────────────────────────────────────────────────────
-- Canvas preferences (theme, grid, accent). Small, one row per user.
create table if not exists public.settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now()
);

grant select, insert, update, delete on public.settings to authenticated;

alter table public.settings enable row level security;

drop policy if exists "users own settings" on public.settings;
create policy "users own settings"
  on public.settings for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
