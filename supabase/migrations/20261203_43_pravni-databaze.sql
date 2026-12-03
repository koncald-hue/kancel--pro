-- Právní databáze: znění zákonů (e-Sbírka, otevřená data) a rozhodnutí soudů, s fulltextovým vyhledáváním.
-- Čte kdokoli přihlášený (jsou to veřejná data), zapisuje jen server přes service role (importní skripty).
begin;

create extension if not exists pg_trgm;

-- bez diakritiky a malými písmeny (translate je immutable, na rozdíl od unaccent)
create or replace function public.legal_fold(t text)
returns text language sql immutable parallel safe as $$
  select translate(lower(coalesce(t, '')), 'áäčďéěëíňóöřšťúůüýž', 'aacdeeeinoorstuuuyz')
$$;

create table if not exists public.legal_acts (
  eli text primary key,                       -- např. /eli/cz/sb/2012/89
  citation text not null,                     -- 89/2012 Sb.
  title text not null,
  short_name text not null default '',        -- občanský zákoník
  version_eli text not null default '',
  effective_from date,
  effective_to date,
  is_repealed boolean not null default false,
  source text not null default 'e-sbirka',
  imported_at timestamptz not null default now()
);

create table if not exists public.legal_provisions (
  id bigserial primary key,
  act_eli text not null references public.legal_acts(eli) on delete cascade,
  ord int not null,                           -- pořadí v zákoně
  depth int not null default 0,
  kind text not null,                         -- Paragraf, Odstavec_Rc, Pismeno_Lb, Nadpis, ...
  label text not null default '',             -- (1), a), § 5
  section text not null default '',           -- § 2079 (nejbližší nadřazený paragraf nebo článek)
  text text not null,
  tsv tsvector generated always as (to_tsvector('simple', public.legal_fold(text))) stored
);
create index if not exists legal_provisions_act_ord on public.legal_provisions (act_eli, ord);
create index if not exists legal_provisions_section on public.legal_provisions (act_eli, section);
create index if not exists legal_provisions_tsv on public.legal_provisions using gin (tsv);

create table if not exists public.legal_decisions (
  id bigserial primary key,
  court text not null,                        -- plný název soudu (Okresní soud v Mostě), u NS/NSS/ÚS zkratka
  case_no text not null,                      -- 33 Cdo 1234/2020
  ecli text not null default '',
  decided_on date,
  title text not null default '',
  keywords text not null default '',
  summary text not null default '',           -- právní věta
  body text not null default '',
  url text not null default '',
  source text not null default '',
  imported_at timestamptz not null default now(),
  tsv tsvector generated always as (to_tsvector('simple', public.legal_fold(case_no || ' ' || title || ' ' || keywords || ' ' || summary || ' ' || body))) stored,
  unique (court, case_no)
);
create index if not exists legal_decisions_tsv on public.legal_decisions using gin (tsv);
create index if not exists legal_decisions_court_date on public.legal_decisions (court, decided_on desc);

-- Rozhodnutí → ustanovení, na která se odvolává (např. § 2910 občanského zákoníku)
create table if not exists public.legal_decision_refs (
  decision_id bigint not null references public.legal_decisions(id) on delete cascade,
  act_eli text not null,
  section text not null,
  primary key (decision_id, act_eli, section)
);
create index if not exists legal_decision_refs_lookup on public.legal_decision_refs (act_eli, section);

alter table public.legal_acts enable row level security;
alter table public.legal_provisions enable row level security;
alter table public.legal_decisions enable row level security;
alter table public.legal_decision_refs enable row level security;
drop policy if exists legal_acts_read on public.legal_acts;
create policy legal_acts_read on public.legal_acts for select to authenticated using (true);
drop policy if exists legal_provisions_read on public.legal_provisions;
create policy legal_provisions_read on public.legal_provisions for select to authenticated using (true);
drop policy if exists legal_decisions_read on public.legal_decisions;
create policy legal_decisions_read on public.legal_decisions for select to authenticated using (true);
drop policy if exists legal_decision_refs_read on public.legal_decision_refs;
create policy legal_decision_refs_read on public.legal_decision_refs for select to authenticated using (true);

-- Dotaz na hledání: slova bez diakritiky, každé jako předpona kmene (česká skloňování: pohledávky ~ pohledávka)
create or replace function public.legal_tsquery(p_q text, p_or boolean default false)
returns tsquery language sql immutable parallel safe as $$
  select coalesce(to_tsquery('simple', nullif(string_agg(
    case when w ~ '^[0-9]+$' then w
         when length(w) > 6 then left(w, length(w) - 2) || ':*'
         when length(w) > 3 then left(w, length(w) - 1) || ':*'
         else w end, case when p_or then ' | ' else ' & ' end), '')), ''::tsquery)
  from regexp_split_to_table(public.legal_fold(p_q), '[^a-z0-9]+') as w
  where w <> '' and (length(w) > 2 or w ~ '^[0-9]+$')
$$;

-- Vyhledávání: zvlášť výsledky v zákonech a v rozhodnutích
drop function if exists public.search_legal_provisions(text, int);
drop function if exists public.search_legal_decisions(text, text, int);
create or replace function public.search_legal_provisions(p_q text, p_limit int default 30, p_or boolean default false)
returns table (id bigint, act_eli text, citation text, act_title text, section text, label text, kind text, snippet text, rank real)
language sql stable security invoker set search_path = public as $$
  with q as (select public.legal_tsquery(p_q, p_or) as tq)
  select p.id, p.act_eli, a.citation, a.title, p.section, p.label, p.kind,
         ts_headline('simple', p.text, q.tq, 'MaxWords=40, MinWords=15, ShortWord=2'),
         ts_rank(p.tsv, q.tq)
  from public.legal_provisions p join public.legal_acts a on a.eli = p.act_eli, q
  where q.tq <> ''::tsquery and p.tsv @@ q.tq and not a.is_repealed
  order by ts_rank(p.tsv, q.tq) desc, p.ord
  limit least(greatest(p_limit, 1), 100)
$$;
grant execute on function public.search_legal_provisions(text, int, boolean) to authenticated;

create or replace function public.search_legal_decisions(p_q text, p_court text default null, p_limit int default 30, p_or boolean default false)
returns table (id bigint, court text, case_no text, decided_on date, title text, summary text, snippet text, url text, rank real)
language sql stable security invoker set search_path = public as $$
  with q as (select public.legal_tsquery(p_q, p_or) as tq)
  select d.id, d.court, d.case_no, d.decided_on, d.title, d.summary,
         ts_headline('simple', coalesce(nullif(d.summary, ''), d.body), q.tq, 'MaxWords=40, MinWords=15, ShortWord=2'),
         d.url, ts_rank(d.tsv, q.tq)
  from public.legal_decisions d, q
  where q.tq <> ''::tsquery and d.tsv @@ q.tq and (p_court is null or d.court ilike p_court || '%')
  order by ts_rank(d.tsv, q.tq) desc, d.decided_on desc nulls last
  limit least(greatest(p_limit, 1), 100)
$$;
grant execute on function public.search_legal_decisions(text, text, int, boolean) to authenticated;

commit;

-- Velikost databáze v MB (pro pojistku importu judikatury; jen service role)
create or replace function public.legal_db_size_mb() returns int language sql security definer set search_path = public as $$
    select (pg_database_size(current_database()) / 1048576)::int
$$;
revoke all on function public.legal_db_size_mb() from public, anon, authenticated;
