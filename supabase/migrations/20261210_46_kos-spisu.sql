-- Koš na spisy: „Smazat spis“ ho jen schová a jde obnovit. Natrvalo se maže až z koše. Jde spustit opakovaně.
-- Spis v koši nevidí nikdo přes běžné dotazy (restriktivní pravidlo na cases a case_access vrací null,
-- takže zmizí i lhůty, soubory, zápisy a další části spisu). Serverové úlohy ho přeskakují samy (deleted_at is null).
begin;

alter table public.cases add column if not exists deleted_at timestamptz;

drop policy if exists "cases_kos_skryt" on public.cases;
create policy "cases_kos_skryt" on public.cases as restrictive for all using (deleted_at is null) with check (deleted_at is null);

create or replace function public.case_access(p_case uuid)
 returns text language sql stable security definer set search_path to 'public' as $$
  select case
    when c.user_id = auth.uid() then 'owner'
    when public.is_substituting(c.user_id) then 'editor'
    else (select m.role from public.case_members m where m.case_id = c.id and m.user_id = auth.uid() and public.same_firm(c.user_id, auth.uid()) and public.has_lawyer_access(auth.uid()))
  end
  from public.cases c where c.id = p_case and c.deleted_at is null;
$$;

-- Do koše smí jen vlastník spisu (stejně jako dosud mazat)
create or replace function public.trash_case(p_case uuid)
 returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or not public.mfa_ok() then raise exception 'Nejste přihlášeni.'; end if;
  update public.cases set deleted_at = now() where id = p_case and user_id = auth.uid() and deleted_at is null;
  if not found then raise exception 'Spis nejde smazat. Smazat ho může jen vlastník.'; end if;
end; $$;

create or replace function public.restore_case(p_case uuid)
 returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or not public.mfa_ok() then raise exception 'Nejste přihlášeni.'; end if;
  if not public.lawyer_tier_for(auth.uid()) and (select count(*) from public.cases where user_id = auth.uid() and deleted_at is null) >= 3 then
    raise exception 'Bezplatný účet umožňuje 3 případy. Nejdřív některý přesuňte do koše.';
  end if;
  update public.cases set deleted_at = null where id = p_case and user_id = auth.uid() and deleted_at is not null;
  if not found then raise exception 'Spis v koši není.'; end if;
end; $$;

create or replace function public.trashed_cases()
 returns table (id uuid, title text, client_name text, deleted_at timestamptz)
 language sql stable security definer set search_path to 'public' as $$
  select c.id, c.title, c.client_name, c.deleted_at from public.cases c
   where c.user_id = auth.uid() and public.mfa_ok() and c.deleted_at is not null
   order by c.deleted_at desc;
$$;

revoke all on function public.trash_case(uuid), public.restore_case(uuid), public.trashed_cases() from public, anon;
grant execute on function public.trash_case(uuid), public.restore_case(uuid), public.trashed_cases() to authenticated;

-- Spisy v koši se nepočítají do limitu bezplatného účtu
do $$
declare d text;
begin
  select pg_get_functiondef('public.enforce_free_limits()'::regprocedure) into d;
  if position('deleted_at is null' in d) = 0 then
    d := replace(d, 'from public.cases where user_id = new.user_id;', 'from public.cases where user_id = new.user_id and deleted_at is null;');
    execute d;
  end if;
end $$;

insert into public.schema_migrations (name) values ('20261210_46_kos-spisu.sql') on conflict do nothing;

commit;
