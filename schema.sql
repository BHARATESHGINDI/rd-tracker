-- RD Payment Tracker - database setup
-- Paste this whole file into Supabase > SQL Editor > New query > Run

create table if not exists public.customers (
  id             uuid primary key default gen_random_uuid(),
  owner          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name           text not null,
  phone          text not null,
  account_no     text,
  monthly_amount numeric(12,2) not null check (monthly_amount > 0),
  start_date     date not null,
  due_day        int  not null check (due_day between 1 and 31),
  total_months   int  not null default 60 check (total_months between 1 and 240),
  notes          text,
  created_at     timestamptz not null default now()
);

create table if not exists public.payments (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  month       date not null,              -- instalment month, always the 1st (e.g. 2026-12-01)
  amount      numeric(12,2) not null check (amount >= 0),
  paid_on     date not null default current_date,
  note        text,
  created_at  timestamptz not null default now(),
  unique (customer_id, month)
);

create index if not exists payments_customer_idx on public.payments(customer_id);

-- Security: only the logged-in admin can see or change their own records.
alter table public.customers enable row level security;
alter table public.payments  enable row level security;

drop policy if exists "admin owns customers" on public.customers;
create policy "admin owns customers" on public.customers
  for all to authenticated
  using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()));

drop policy if exists "admin owns payments" on public.payments;
create policy "admin owns payments" on public.payments
  for all to authenticated
  using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()));

revoke all on public.customers, public.payments from anon;
grant select, insert, update, delete on public.customers, public.payments to authenticated;
