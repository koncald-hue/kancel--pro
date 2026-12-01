-- Doporuč kolegu: každý advokát má osobní odkaz /kancelar?doporuceni=KÓD.
-- Doporučená kancelář dostane zkušební dobu 30 dní místo 14. Doporučitel dostane +1 měsíc přístupu zdarma,
-- jakmile doporučená kancelář poprvé zaplatí předplatné (odměna jen za skutečně platící kancelář, ne za registraci).
begin;

create table if not exists public.referral_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now()
);
alter table public.referral_codes enable row level security;
drop policy if exists "referral_codes_own" on public.referral_codes;
create policy "referral_codes_own" on public.referral_codes for select using (auth.uid() = user_id or public.is_staff());

create table if not exists public.referrals (
  referred_id uuid primary key references auth.users(id) on delete cascade,
  referrer_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  rewarded_at timestamptz,
  check (referred_id <> referrer_id)
);
create index if not exists referrals_referrer_idx on public.referrals(referrer_id);
alter table public.referrals enable row level security;
drop policy if exists "referrals_referrer" on public.referrals;
create policy "referrals_referrer" on public.referrals for select using (auth.uid() = referrer_id or public.is_staff());

-- Osobní kód přihlášeného uživatele (založí se při prvním dotazu)
create or replace function public.my_referral_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v text; abc text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; i int;
begin
  if uid is null then raise exception 'not_logged_in'; end if;
  select code into v from public.referral_codes where user_id = uid;
  if v is not null then return v; end if;
  loop
    v := 'KP-';
    for i in 1..6 loop v := v || substr(abc, 1 + floor(random() * length(abc))::int, 1); end loop;
    begin
      insert into public.referral_codes (user_id, code) values (uid, v);
      return v;
    exception when unique_violation then
      if exists (select 1 from public.referral_codes where user_id = uid) then return (select code from public.referral_codes where user_id = uid); end if;
    end;
  end loop;
end;
$$;
revoke all on function public.my_referral_code() from public;
grant execute on function public.my_referral_code() to authenticated;

-- Uplatnění doporučení novou kanceláří: jen se zkušebním přístupem, bez zaplacené objednávky a jen jednou.
-- Zkušební doba se prodlouží na 30 dní od dneška (nikdy nezkrátí).
create or replace function public.claim_referral(p_code text)
returns date
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v_referrer uuid; a public.lawyer_access;
begin
  if uid is null then raise exception 'not_logged_in'; end if;
  select user_id into v_referrer from public.referral_codes where code = upper(btrim(coalesce(p_code, '')));
  if v_referrer is null then raise exception 'code_invalid'; end if;
  if v_referrer = uid then raise exception 'own_code'; end if;
  if exists (select 1 from public.referrals where referred_id = uid) then raise exception 'already_referred'; end if;
  if exists (select 1 from public.lawyer_orders where user_id = uid and status = 'paid') then raise exception 'already_paid'; end if;
  select * into a from public.lawyer_access where user_id = uid for update;
  if not found or a.status <> 'trial' then raise exception 'no_trial'; end if;
  insert into public.referrals (referred_id, referrer_id) values (uid, v_referrer);
  update public.lawyer_access set until = greatest(coalesce(until, current_date), current_date + 30) where user_id = uid;
  return (select until from public.lawyer_access where user_id = uid);
end;
$$;
revoke all on function public.claim_referral(text) from public;
grant execute on function public.claim_referral(text) to authenticated;

-- Odměna doporučiteli při první platbě doporučené kanceláře: +1 měsíc (balíček kanceláře, kterou vede, jinak vlastní přístup)
create or replace function public.reward_referrer_on_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare r public.referrals; f public.firms; v_until date;
begin
  if new.status <> 'paid' or old.status = 'paid' then return new; end if;
  select * into r from public.referrals where referred_id = new.user_id and rewarded_at is null for update;
  if not found then return new; end if;

  select f2.* into f from public.firms f2 join public.firm_members m on m.firm_id = f2.id and m.role = 'owner' where m.user_id = r.referrer_id;
  if found and f.until is not null and f.until >= current_date then
    v_until := (f.until + interval '1 month')::date;
    update public.firms set until = v_until where id = f.id;
    update public.lawyer_access l set until = v_until
      from public.firm_members m where m.firm_id = f.id and l.user_id = m.user_id and l.firm_id = f.id and l.status = 'active';
  else
    update public.lawyer_access
      set status = case when status in ('trial', 'expired', 'requested') then 'active' else status end,
          until = (greatest(coalesce(until, current_date), current_date) + interval '1 month')::date
      where user_id = r.referrer_id;
  end if;
  update public.referrals set rewarded_at = now() where referred_id = r.referred_id;
  return new;
end;
$$;
drop trigger if exists lawyer_orders_referral_reward on public.lawyer_orders;
create trigger lawyer_orders_referral_reward after update of status on public.lawyer_orders
  for each row execute function public.reward_referrer_on_payment();

commit;
