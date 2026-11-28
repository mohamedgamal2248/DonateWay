-- Weekly giving through Pi subscriptions (Testnet v1 contract).
-- Plans = Pi subscription services registered by the merchant wallet; subs = a donor's on-chain subscription.
-- Each charged period becomes a normal completed donation (payment_id "sub:<sub_id>:<n>").

create table if not exists public.dw_sub_plans (
  id          uuid primary key default gen_random_uuid(),
  service_id  text not null unique,
  amount      numeric(20,7) not null check (amount > 0),
  period_secs bigint not null check (period_secs > 0),
  label       text,
  campaign_id uuid references public.dw_campaigns(id),  -- null = general fund
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.dw_subs (
  id                 uuid primary key default gen_random_uuid(),
  pi_uid             text not null references public.dw_users(pi_uid),
  plan_id            uuid not null references public.dw_sub_plans(id),
  subscriber_address text not null,
  sub_id             text not null unique,
  subscribe_txid     text,
  auto_renew         boolean not null default true,
  status             text not null default 'active' check (status in ('active','cancelled','ended')),
  periods_recorded   int not null default 0,
  last_end_ts        bigint not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists dw_subs_user_idx on public.dw_subs(pi_uid);
create index if not exists dw_subs_plan_idx on public.dw_subs(plan_id);

alter table public.dw_sub_plans enable row level security;
alter table public.dw_subs enable row level security;

-- Testnet twins (the server rewrites dw_* to dwt_* on testnet hosts).
create table if not exists public.dwt_sub_plans (like public.dw_sub_plans including all);
create table if not exists public.dwt_subs (like public.dw_subs including all);
alter table public.dwt_sub_plans add constraint dwt_sub_plans_campaign_fkey foreign key (campaign_id) references public.dwt_campaigns(id);
alter table public.dwt_subs add constraint dwt_subs_user_fkey foreign key (pi_uid) references public.dwt_users(pi_uid);
alter table public.dwt_subs add constraint dwt_subs_plan_fkey foreign key (plan_id) references public.dwt_sub_plans(id);
alter table public.dwt_sub_plans enable row level security;
alter table public.dwt_subs enable row level security;
