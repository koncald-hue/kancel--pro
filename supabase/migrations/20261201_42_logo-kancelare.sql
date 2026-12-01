-- Logo kanceláře: místo značky Kancelář Pro u jména nahoře v aplikaci.
-- Kdo je členem kanceláře (firms), logo je společné: nahrát ho smí vedoucí a správce, všichni členové ho vidí.
-- Samostatný advokát bez kanceláře má logo u svého účtu. Ukládá se zmenšené jako PNG/JPEG/WebP (data URL, nejvýš ~60 kB).
begin;

alter table public.firms add column if not exists logo text not null default '' check (char_length(logo) <= 80000);
alter table public.lawyer_access add column if not exists firm_logo text not null default '' check (char_length(firm_logo) <= 80000);

create or replace function public.my_firm_logo()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select f.logo from public.firm_members m join public.firms f on f.id = m.firm_id where m.user_id = auth.uid()),
    (select la.firm_logo from public.lawyer_access la where la.user_id = auth.uid()),
    ''
  );
$$;
revoke all on function public.my_firm_logo() from public;
grant execute on function public.my_firm_logo() to authenticated;

create or replace function public.save_firm_logo(p_logo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_logo text := coalesce(p_logo, ''); v_member public.firm_members;
begin
  if v_logo <> '' and v_logo !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$' then raise exception 'Logo musí být obrázek PNG, JPEG nebo WebP.'; end if;
  if char_length(v_logo) > 80000 then raise exception 'Logo je příliš velké.'; end if;
  select * into v_member from public.firm_members where user_id = auth.uid();
  if found then
    if v_member.role not in ('owner', 'admin') then raise exception 'Logo kanceláře smí měnit jen vedoucí nebo správce.'; end if;
    update public.firms set logo = v_logo where id = v_member.firm_id;
  else
    update public.lawyer_access set firm_logo = v_logo where user_id = auth.uid();
    if not found then raise exception 'Nejdřív zahajte zkušební přístup.'; end if;
  end if;
end;
$$;
revoke all on function public.save_firm_logo(text) from public;
grant execute on function public.save_firm_logo(text) to authenticated;

commit;
