-- Uchazeči o práci a stáže z inzerátů zadaných přes Kancelář Pro.
-- Přihláška z webu Studuj právo se uloží sem (ne do e-mailu): vidí ji ten, kdo inzerát zadal, vedoucí a správci kanceláře
-- a členové, kterým vedoucí zapnul „Smí řešit nábor“. CV leží v soukromém úložišti a stahuje se jen přes server.
-- Přihlášky se po 6 měsících mažou (sloupec expires_at, maže je /api/cron/uchazeci).
begin;

alter table public.firm_members add column if not exists can_recruit boolean not null default false;

create table if not exists public.job_applicants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,   -- účet, který inzerát zadal
  offer_id bigint not null,                                           -- id nabídky na Studuj právo
  offer_title text not null default '',
  name text not null check (char_length(name) between 2 and 120),
  email text not null default '' check (char_length(email) <= 160),
  phone text not null default '' check (char_length(phone) <= 40),
  message text not null default '' check (char_length(message) <= 4000),
  cv_path text,
  cv_name text not null default '',
  cv_size integer not null default 0,
  status text not null default 'new' check (status in ('new', 'invited', 'rejected', 'hired')),
  note text not null default '' check (char_length(note) <= 4000),
  consent_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid,
  expires_at timestamptz not null default (now() + interval '6 months')
);
create index if not exists job_applicants_user_idx on public.job_applicants (user_id, created_at desc);
create index if not exists job_applicants_expiry_idx on public.job_applicants (expires_at);

-- Kdo smí s přihláškami nakládat: zadavatel inzerátu, vedoucí/správce jeho kanceláře, nebo člen s příznakem can_recruit
create or replace function public.can_recruit(p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() = p_owner or exists (
    select 1 from public.firm_members me join public.firm_members o on o.firm_id = me.firm_id
    where me.user_id = auth.uid() and o.user_id = p_owner and (me.role in ('owner', 'admin') or me.can_recruit)
  );
$$;
revoke all on function public.can_recruit(uuid) from public;
grant execute on function public.can_recruit(uuid) to authenticated;

alter table public.job_applicants enable row level security;
drop policy if exists applicants_read on public.job_applicants;
create policy applicants_read on public.job_applicants for select to authenticated using (public.can_recruit(user_id));
drop policy if exists applicants_update on public.job_applicants;
create policy applicants_update on public.job_applicants for update to authenticated using (public.can_recruit(user_id)) with check (public.can_recruit(user_id));
drop policy if exists applicants_delete on public.job_applicants;
create policy applicants_delete on public.job_applicants for delete to authenticated using (public.can_recruit(user_id));
-- vkládá jen server (service role) při přijetí přihlášky

-- Počet nových přihlášek pro odznak v menu
create or replace function public.new_applicant_count()
returns integer language sql stable security invoker set search_path = public as $$
  select count(*)::int from public.job_applicants where status = 'new'
$$;
grant execute on function public.new_applicant_count() to authenticated;

-- Vedoucí a správce zapíná členům právo řešit nábor
create or replace function public.firm_recruit_flags()
returns table (user_id uuid, can_recruit boolean)
language sql stable security definer set search_path = public as $$
  select m.user_id, m.can_recruit from public.firm_members m
  where m.firm_id = (select firm_id from public.firm_members where user_id = auth.uid() and role in ('owner', 'admin'))
$$;
revoke all on function public.firm_recruit_flags() from public;
grant execute on function public.firm_recruit_flags() to authenticated;

create or replace function public.set_member_recruit(p_user uuid, p_value boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_firm uuid;
begin
  select firm_id into v_firm from public.firm_members where user_id = auth.uid() and role in ('owner', 'admin');
  if v_firm is null then raise exception 'Právo řešit nábor smí měnit jen vedoucí nebo správce kanceláře.'; end if;
  update public.firm_members set can_recruit = coalesce(p_value, false) where user_id = p_user and firm_id = v_firm and role = 'member';
end;
$$;
revoke all on function public.set_member_recruit(uuid, boolean) from public;
grant execute on function public.set_member_recruit(uuid, boolean) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit)
values ('applicant-cvs', 'applicant-cvs', false, 3145728)
on conflict (id) do update set public = false, file_size_limit = 3145728;

commit;
