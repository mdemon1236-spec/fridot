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

-- Chat between clients and admins
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz default now()
);
create index if not exists messages_user_idx on public.messages(user_id, created_at);
alter table public.messages enable row level security;
drop policy if exists "messages read" on public.messages;
create policy "messages read" on public.messages for select using (user_id = auth.uid() or is_admin());
drop policy if exists "messages send" on public.messages;
create policy "messages send" on public.messages for insert with check (sender_id = auth.uid() and (user_id = auth.uid() or is_admin()));
grant select, insert on public.messages to authenticated;
alter publication supabase_realtime add table public.messages;

-- Chat rules: blocking, urgent flag, admin online status, who may chat
alter table public.profiles add column if not exists blocked boolean not null default false;
alter table public.messages add column if not exists urgent boolean not null default false;
create table if not exists public.site_status (id int primary key default 1 check (id = 1), admin_last_seen timestamptz);
insert into public.site_status (id) values (1) on conflict do nothing;
alter table public.site_status enable row level security;
drop policy if exists "status read" on public.site_status;
create policy "status read" on public.site_status for select using (true);
drop policy if exists "status admin" on public.site_status;
create policy "status admin" on public.site_status for update using (is_admin());
grant select on public.site_status to anon, authenticated;
grant update on public.site_status to authenticated;
create or replace function public.can_chat(uid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select not coalesce((select blocked from profiles where id = uid), true)
    and exists (select 1 from subscriptions s where s.user_id = uid
      and (s.status = 'active' or (s.status = 'pending_payment' and s.created_at > now() - interval '24 hours'))) $$;
grant execute on function public.can_chat(uuid) to authenticated;
drop policy if exists "messages send" on public.messages;
create policy "messages send" on public.messages for insert with check (
  sender_id = auth.uid() and (is_admin() or (user_id = auth.uid() and can_chat(auth.uid()))));
create or replace function public.protect_profile() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if new.role is distinct from old.role and (not is_owner() or old.role = 'owner') then
      raise exception 'Only the owner can change roles';
    end if;
    if not is_admin() then new.blocked := old.blocked; end if;
    if old.role = 'owner' then new.blocked := false; end if;
    new.email := old.email;
  end if;
  return new;
end $$;

-- Payment page + automation: settings, keyword auto replies, auto messages
alter table public.messages add column if not exists auto boolean not null default false;
create table if not exists public.settings (key text primary key, value jsonb not null default '{}'::jsonb);
alter table public.settings enable row level security;
drop policy if exists "settings read" on public.settings;
create policy "settings read" on public.settings for select to authenticated using (true);
drop policy if exists "settings admin" on public.settings;
create policy "settings admin" on public.settings for all using (is_admin()) with check (is_admin());
grant select, insert, update on public.settings to authenticated;
create table if not exists public.auto_replies (
  id uuid primary key default gen_random_uuid(), keyword text not null, reply text not null,
  active boolean not null default true, created_at timestamptz default now());
alter table public.auto_replies enable row level security;
drop policy if exists "auto admin" on public.auto_replies;
create policy "auto admin" on public.auto_replies for all using (is_admin()) with check (is_admin());
grant select, insert, update, delete on public.auto_replies to authenticated;
insert into public.settings (key, value) values
 ('payment_methods', jsonb_build_object('text', E'Binance Pay (USDT)\nWe will share our Binance Pay ID in the chat.\n\nNo Binance? Tell us in the chat which method you can use (bank transfer, PayPal, Payoneer...) and we will check it for you.')),
 ('payment_message', jsonb_build_object('text', E'Hi! Thanks for choosing the {plan} plan ({amount}, {billing}).\nRight now we take payments through Binance Pay. Reply "binance" and we will send our Binance Pay ID.\nNo Binance? Tell us how you can pay and we will sort it out.\nYour plan starts as soon as we confirm your payment.'))
on conflict (key) do nothing;
insert into public.auto_replies (keyword, reply)
select * from (values
 ('binance', E'Great! We will share our Binance Pay ID here shortly. After you pay, post a screenshot of the payment in this chat so we can confirm it.'),
 ('refund', E'Refunds go out by bank transfer, PayPal or Payoneer within 7-10 days, minus transaction fees. Full details: Refund policy on our Policies page.'),
 ('revision', E'Every video includes 2 free revisions. Extra revisions are charged separately, and we tell you the price first.'),
 ('how long', E'Delivery time depends on your plan and video length. We work in Bangladesh working hours, so allow for that. Mark a message as urgent if you need it fast.')
) v(k, r) where not exists (select 1 from public.auto_replies);
create or replace function public.owner_id() returns uuid language sql stable security definer set search_path = public as
$$ select id from profiles where role = 'owner' order by created_at limit 1 $$;
create or replace function public.on_sub_created() returns trigger language plpgsql security definer set search_path = public as $$
declare msg text; oid uuid := owner_id();
begin
  select value->>'text' into msg from settings where key = 'payment_message';
  if new.status = 'pending_payment' and coalesce(msg,'') <> '' and oid is not null then
    insert into messages (user_id, sender_id, body, auto) values (new.user_id, oid,
      replace(replace(replace(msg, '{plan}', initcap(new.plan)), '{amount}', '$' || new.price::text), '{billing}', replace(new.billing, '_', ' ')), true);
  end if;
  return new;
end $$;
drop trigger if exists sub_created on public.subscriptions;
create trigger sub_created after insert on public.subscriptions for each row execute function public.on_sub_created();
create or replace function public.on_message() returns trigger language plpgsql security definer set search_path = public as $$
declare rep text; oid uuid := owner_id();
begin
  if new.auto or new.sender_id <> new.user_id or oid is null then return new; end if;
  select reply into rep from auto_replies where active and position(lower(keyword) in lower(new.body)) > 0
    order by length(keyword) desc limit 1;
  if rep is not null and not exists (select 1 from messages m where m.user_id = new.user_id and m.auto and m.body = rep
      and m.created_at > now() - interval '10 minutes') then
    insert into messages (user_id, sender_id, body, auto) values (new.user_id, oid, rep, true);
  end if;
  return new;
end $$;
drop trigger if exists message_auto on public.messages;
create trigger message_auto after insert on public.messages for each row execute function public.on_message();
drop policy if exists "messages send" on public.messages;
create policy "messages send" on public.messages for insert with check (
  sender_id = auth.uid() and (is_admin() or (user_id = auth.uid() and auto = false and can_chat(auth.uid()))));
alter publication supabase_realtime add table public.subscriptions;

-- Renewal reminders: daily at 10 AM Bangladesh time. Emails at 10, 8, 6, 4, 3, 2, 1 and 0 days before the plan ends.
-- Emails need a Resend API key saved in Supabase Vault as 'resend_api_key' (and optionally 'mail_from').
create extension if not exists pg_net;
create extension if not exists pg_cron;
alter table public.subscriptions drop constraint if exists subscriptions_status_check;
alter table public.subscriptions add constraint subscriptions_status_check check (status in ('pending_payment','active','cancelled','expired'));
create table if not exists public.reminder_log (
  sub_id uuid references public.subscriptions(id) on delete cascade, days_left int, sent_at timestamptz default now(),
  primary key (sub_id, days_left));
alter table public.reminder_log enable row level security;
create or replace function public.send_renewal_reminders() returns int language plpgsql security definer set search_path = public as $$
declare r record; k text; f text; n int := 0; site text := 'https://mdemon1236-spec.github.io/fridot/';
begin
  update subscriptions set status = 'expired' where status = 'active' and period_end < current_date;
  select decrypted_secret into k from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  if k is null then return 0; end if;
  select decrypted_secret into f from vault.decrypted_secrets where name = 'mail_from' limit 1;
  for r in select s.id, s.plan, s.billing, s.period_end, p.email, p.full_name, (s.period_end - current_date) as dl
      from subscriptions s join profiles p on p.id = s.user_id
      where s.status = 'active' and s.plan <> 'mentor' and s.period_end is not null
        and (s.period_end - current_date) in (10, 8, 6, 4, 3, 2, 1, 0)
        and not exists (select 1 from reminder_log l where l.sub_id = s.id and l.days_left = (s.period_end - current_date))
  loop
    perform net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
      body := jsonb_build_object(
        'from', coalesce(f, 'Fridot <onboarding@resend.dev>'), 'to', jsonb_build_array(r.email), 'reply_to', 'mdemon1236@gmail.com',
        'subject', case when r.dl = 0 then 'Your Fridot plan renews today' else 'Renew your Fridot plan: ' || r.dl || ' days left' end,
        'html', format('<div style="font-family:Arial,sans-serif;background:#0B0A12;color:#F2F1FA;padding:32px;border-radius:16px"><h2 style="margin:0 0 12px"><span style="color:#C4F000">F</span>ridot<span style="color:#7C5CFF">.</span></h2><p>Hi %s,</p><p>%s</p><p>Renew your subscription so your service isn''t interrupted.</p><p><a href="%s" style="background:#C4F000;color:#0B0A12;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold;display:inline-block">Renew subscription</a></p><p style="color:#8E8AA6">Questions? Just reply to this email.<br>Fridot by Don Bhai</p></div>',
          coalesce(r.full_name, 'there'),
          case when r.dl = 0 then 'Your ' || initcap(r.plan) || ' plan renews today.' else 'Your ' || initcap(r.plan) || ' plan renews on ' || to_char(r.period_end, 'Mon DD, YYYY') || ' (' || r.dl || ' days left).' end,
          site || 'dashboard.html?plan=' || r.plan || '&billing=' || r.billing)));
    insert into reminder_log (sub_id, days_left) values (r.id, r.dl);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.send_renewal_reminders() from public, anon, authenticated;
select cron.unschedule('fridot-renewal-reminders') where exists (select 1 from cron.job where jobname = 'fridot-renewal-reminders');
select cron.schedule('fridot-renewal-reminders', '0 4 * * *', 'select public.send_renewal_reminders()');

-- Email through Brevo (free, 300/day). Needs a Vault secret named 'brevo_api_key'.
create or replace function public.send_mail(to_email text, subject text, html text) returns void language plpgsql security definer set search_path = public as $$
declare k text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'brevo_api_key' limit 1;
  if k is null or to_email is null then return; end if;
  perform net.http_post(url := 'https://api.brevo.com/v3/smtp/email',
    headers := jsonb_build_object('api-key', k, 'Content-Type', 'application/json', 'accept', 'application/json'),
    body := jsonb_build_object('sender', jsonb_build_object('name', 'Fridot', 'email', 'mdemon1236@gmail.com'),
      'to', jsonb_build_array(jsonb_build_object('email', to_email)), 'replyTo', jsonb_build_object('email', 'mdemon1236@gmail.com'),
      'subject', subject, 'htmlContent', html));
end $$;
revoke execute on function public.send_mail(text, text, text) from public, anon, authenticated;
create or replace function public.mail_html(inner_html text, btn_text text, btn_url text) returns text language sql immutable as $$
  select '<div style="font-family:Arial,sans-serif;background:#0B0A12;color:#F2F1FA;padding:32px;border-radius:16px"><h2 style="margin:0 0 12px"><span style="color:#C4F000">F</span>ridot<span style="color:#7C5CFF">.</span></h2>'
    || inner_html || '<p><a href="' || btn_url || '" style="background:#C4F000;color:#0B0A12;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold;display:inline-block">' || btn_text
    || '</a></p><p style="color:#8E8AA6">Questions? Just reply to this email.<br>Fridot by Don Bhai</p></div>' $$;
create or replace function public.send_renewal_reminders() returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; site text := 'https://mdemon1236-spec.github.io/fridot/';
begin
  update subscriptions set status = 'expired' where status = 'active' and period_end < current_date;
  if not exists (select 1 from vault.decrypted_secrets where name = 'brevo_api_key') then return 0; end if;
  for r in select s.id, s.plan, s.billing, s.period_end, p.email, p.full_name, (s.period_end - current_date) as dl
      from subscriptions s join profiles p on p.id = s.user_id
      where s.status = 'active' and s.plan <> 'mentor' and s.period_end is not null
        and (s.period_end - current_date) in (10, 8, 6, 4, 3, 2, 1, 0)
        and not exists (select 1 from reminder_log l where l.sub_id = s.id and l.days_left = (s.period_end - current_date))
  loop
    perform send_mail(r.email,
      case when r.dl = 0 then 'Your Fridot plan renews today' else 'Renew your Fridot plan: ' || r.dl || ' days left' end,
      mail_html(format('<p>Hi %s,</p><p>%s</p><p>Renew your subscription so your service isn''t interrupted.</p>', coalesce(r.full_name, 'there'),
        case when r.dl = 0 then 'Your ' || initcap(r.plan) || ' plan renews today.'
             else 'Your ' || initcap(r.plan) || ' plan renews on ' || to_char(r.period_end, 'Mon DD, YYYY') || ' (' || r.dl || ' days left).' end),
        'Renew subscription', site || 'dashboard.html?plan=' || r.plan || '&billing=' || r.billing));
    insert into reminder_log (sub_id, days_left) values (r.id, r.dl);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.send_renewal_reminders() from public, anon, authenticated;
create or replace function public.on_order_done() returns trigger language plpgsql security definer set search_path = public as $$
declare p record; t text := replace(replace(new.title, '<', '&lt;'), '>', '&gt;');
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    select email, full_name into p from profiles where id = new.user_id;
    perform send_mail(p.email, 'Your video "' || new.title || '" is ready',
      mail_html(format('<p>Hi %s,</p><p>Your video <b>%s</b> is ready.</p><p>You have 2 free revisions. Reply here or use the chat on our site if you want changes.</p>', coalesce(p.full_name, 'there'), t),
        case when new.delivery_link is not null then 'Download your video' else 'Open your dashboard' end,
        coalesce(new.delivery_link, 'https://mdemon1236-spec.github.io/fridot/dashboard.html')));
  end if;
  return new;
end $$;
drop trigger if exists order_done on public.orders;
create trigger order_done after update on public.orders for each row execute function public.on_order_done();

-- Payment message shows the full amount to pay (yearly = 12 months) and the Binance Order ID wording
create or replace function public.on_sub_created() returns trigger language plpgsql security definer set search_path = public as $$
declare msg text; oid uuid := owner_id(); amt text;
begin
  select value->>'text' into msg from settings where key = 'payment_message';
  amt := case when new.billing = 'yearly' then '$' || (new.price * 12)::text || ' total for the year ($' || new.price::text || '/mo x 12)'
              when new.billing = 'monthly' then '$' || new.price::text || ' per month' else '$' || new.price::text end;
  if new.status = 'pending_payment' and coalesce(msg,'') <> '' and oid is not null then
    insert into messages (user_id, sender_id, body, auto) values (new.user_id, oid,
      replace(replace(replace(msg, '{plan}', initcap(new.plan)), '{amount}', amt), '{billing}', replace(new.billing, '_', ' ')), true);
  end if;
  return new;
end $$;
update public.auto_replies set reply = 'Great! We will share our Binance Pay ID here shortly. After you pay, send your Binance Pay Order ID in this chat so we can confirm your payment.' where keyword = 'binance';
