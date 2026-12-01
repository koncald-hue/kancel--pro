-- Kódy pro zakládající kanceláře: osobní jednorázový kód odemkne na 3 měsíce zdarma balíček kanceláře pro 5 advokátů
-- (k tomu 2 místa pro koncipienty, viz trainee_seats). Kancelář si tak vyzkouší i práci v týmu.
-- Kódy zakládá správce (Správa → Advokáti a předplatné). Kancelář kód uplatní přes odkaz /kancelar?kod=… nebo ho zadá ručně.
-- Nic se samo neobnovuje a karta se nezadává; po skončení se kancelář otevře až po zaplacení, data zůstanou.
begin;

create table if not exists public.founding_codes (
  code text primary key,
  label text not null default '',
  days int not null default 90 check (days between 1 and 365),
  seats int not null default 5 check (seats in (2, 3, 5, 10, 20)),
  used_by uuid references auth.users(id) on delete set null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.founding_codes add column if not exists seats int not null default 5 check (seats in (2, 3, 5, 10, 20));
alter table public.founding_codes enable row level security;
drop policy if exists "founding_codes_staff" on public.founding_codes;
create policy "founding_codes_staff" on public.founding_codes for all using (public.is_staff()) with check (public.is_staff());

create or replace function public.redeem_founding_code(p_code text)
returns date
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  c public.founding_codes;
  a public.lawyer_access;
  v_firm public.firms;
  v_until date;
begin
  if uid is null then raise exception 'not_logged_in'; end if;
  select * into c from public.founding_codes where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then raise exception 'code_invalid'; end if;
  if c.used_by is not null and c.used_by <> uid then raise exception 'code_used'; end if;
  v_until := current_date + c.days;

  -- Opakované uplatnění stejným účtem nic neprodlužuje
  if c.used_by = uid then return (select until from public.lawyer_access where user_id = uid); end if;

  -- Kdo už má zaplacené předplatné nebo balíček na delší dobu, tomu kód nic nedá
  select * into a from public.lawyer_access where user_id = uid for update;
  if found and a.status = 'active' and (a.until is null or a.until >= v_until) then raise exception 'already_paid'; end if;

  -- Kancelář, kterou uživatel vede; člen cizí kanceláře kód uplatnit nemůže
  select f.* into v_firm from public.firms f join public.firm_members m on m.firm_id = f.id and m.role = 'owner' where m.user_id = uid;
  if not found then
    if exists (select 1 from public.firm_members where user_id = uid) then raise exception 'member_of_other'; end if;
    insert into public.firms (owner_id, name)
      values (uid, coalesce(nullif(btrim(coalesce(a.firm_name, '')), ''), nullif(btrim(coalesce(a.display_name, '')), ''), 'Moje kancelář'))
      returning * into v_firm;
    insert into public.firm_members (user_id, firm_id, role) values (uid, v_firm.id, 'owner');
  end if;
  update public.firms set seats = greatest(coalesce(seats, 0), c.seats), until = greatest(coalesce(until, current_date), v_until) where id = v_firm.id;

  -- Přístup vedoucímu a členům kanceláře
  insert into public.lawyer_access (user_id, email, status, until, firm_id)
    values (uid, coalesce((select email from auth.users where id = uid), ''), 'active', v_until, v_firm.id)
  on conflict (user_id) do nothing;
  update public.lawyer_access l set status = 'active', until = v_until, firm_id = v_firm.id
    from public.firm_members m
    where m.firm_id = v_firm.id and l.user_id = m.user_id
      and (l.firm_id = v_firm.id or (l.firm_id is null and (l.status <> 'active' or l.until is null or l.until < v_until)));

  update public.founding_codes set used_by = uid, used_at = now() where code = c.code;
  return v_until;
end;
$$;
revoke all on function public.redeem_founding_code(text) from public;
grant execute on function public.redeem_founding_code(text) to authenticated;

commit;
