-- Weekly giving approves 4 weeks at a time. The app tracks how many renewals the donor's approval still covers
-- and reminds them to renew it (about once a month).
alter table public.dw_subs  add column if not exists approved_renewals int not null default 4, add column if not exists reminded_at date;
alter table public.dwt_subs add column if not exists approved_renewals int not null default 4, add column if not exists reminded_at date;

-- One row per accepted extendSubscription transaction, so the same transaction cannot add weeks twice.
create table if not exists public.dw_sub_extends (tx text primary key, sub_row uuid not null references public.dw_subs(id) on delete cascade, created_at timestamptz not null default now());
create table if not exists public.dwt_sub_extends (tx text primary key, sub_row uuid not null references public.dwt_subs(id) on delete cascade, created_at timestamptz not null default now());
alter table public.dw_sub_extends enable row level security;
alter table public.dwt_sub_extends enable row level security;
