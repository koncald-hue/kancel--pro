-- Formátované vzory dokumentů: obsah z editoru (písmo, velikost, seznamy, tabulky, políčka) a z importu .docx.
-- Sloupec body zůstává jako textové zrcadlo (hledání, doplněk do Wordu); starší vzory mají content = null a fungují beze změny.
begin;

alter table public.lawyer_templates add column if not exists content jsonb;
alter table public.lawyer_templates drop constraint if exists lawyer_templates_content_size;
alter table public.lawyer_templates add constraint lawyer_templates_content_size check (content is null or pg_column_size(content) <= 1500000);

commit;
