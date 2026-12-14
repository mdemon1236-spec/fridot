-- Fridot database. Paste all of this into Supabase → SQL Editor → Run (once).
-- Main admin (owner) email:
--   change 'mdemon1236@gmail.com' below if it ever changes.

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  role text not null default 'client' check (role in ('client','admin','owner')),
  created_at timestamptz default now()
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan text not null check (plan in ('standard','pro','max','mentor')),
  billing text not null check (billing in ('monthly','yearly','one_time')),
  price numeric not null,
  minutes_total int not null default 0,
  minutes_used int not null default 0,
  status text not null default 'pending_payment' check (status in ('pending_payment','active','cancelled')),
  period_end date,
  created_at timestamptz default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  title text not null,
  drive_link text not null,
  minutes int not null default 0,
  notes text,
  status text not null default 'submitted' check (status in ('submitted','in_progress','in_review','completed')),
  revisions_used int not null default 0,
  delivery_link text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Helpers
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from profiles where id = auth.uid() and role in ('admin','owner')) $$;
create or replace function public.is_owner() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from profiles where id = auth.uid() and role = 'owner') $$;

-- Create a profile on every new sign-up (Google name/photo copied automatically)
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name, avatar_url, role) values (
    new.id, new.email,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email,'@',1)),
    coalesce(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture'),
    case when lower(new.email) = lower('mdemon1236@gmail.com') then 'owner' else 'client' end)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Only the owner can change roles; nobody can demote the owner from the site
create or replace function public.protect_profile() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if new.role is distinct from old.role and (not is_owner() or old.role = 'owner') then
      raise exception 'Only the owner can change roles';
    end if;
    new.email := old.email;
  end if;
  return new;
end $$;
drop trigger if exists protect_profile on public.profiles;
create trigger protect_profile before update on public.profiles for each row execute function public.protect_profile();

-- Row level security
alter table public.profiles enable row level security;
alter table public.subscriptions enable row level security;
alter table public.orders enable row level security;

drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select using (id = auth.uid() or is_admin());
drop policy if exists "profiles update" on public.profiles;
create policy "profiles update" on public.profiles for update using (id = auth.uid() or is_admin());

drop policy if exists "subs read" on public.subscriptions;
create policy "subs read" on public.subscriptions for select using (user_id = auth.uid() or is_admin());
drop policy if exists "subs request" on public.subscriptions;
create policy "subs request" on public.subscriptions for insert with check (user_id = auth.uid() and status = 'pending_payment' and minutes_used = 0);
drop policy if exists "subs admin" on public.subscriptions;
create policy "subs admin" on public.subscriptions for update using (is_admin());
drop policy if exists "subs admin delete" on public.subscriptions;
create policy "subs admin delete" on public.subscriptions for delete using (is_admin());

drop policy if exists "orders read" on public.orders;
create policy "orders read" on public.orders for select using (user_id = auth.uid() or is_admin());
drop policy if exists "orders submit" on public.orders;
create policy "orders submit" on public.orders for insert with check (
  user_id = auth.uid() and status = 'submitted' and revisions_used = 0 and delivery_link is null
  and exists (select 1 from subscriptions s where s.id = subscription_id and s.user_id = auth.uid() and s.status = 'active'));
drop policy if exists "orders admin" on public.orders;
create policy "orders admin" on public.orders for update using (is_admin());
drop policy if exists "orders admin delete" on public.orders;
create policy "orders admin delete" on public.orders for delete using (is_admin());

-- Profile photos (public bucket, each user writes only to their own folder)
insert into storage.buckets (id, name, public) values ('avatars','avatars',true) on conflict (id) do nothing;
drop policy if exists "avatar upload" on storage.objects;
create policy "avatar upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "avatar update" on storage.objects;
create policy "avatar update" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- API access (needed because new projects no longer expose tables automatically; RLS above still protects rows)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles, public.subscriptions, public.orders to authenticated;
grant execute on function public.is_admin(), public.is_owner() to authenticated;
