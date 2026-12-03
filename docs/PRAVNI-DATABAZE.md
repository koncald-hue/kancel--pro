# Právní databáze

Modul `/kancelar/pravo`: fulltext v zákonech (znění platné k datu importu) a v rozhodnutích soudů, čtení po paragrafech, zadání „§ 2910 oz“.

## Stav (3. 12. 2026)
- **Zákony: hotovo.** 24 předpisů, cca 56 tisíc ustanovení (OZ, ZOK, OSŘ, TŘ, TZ, ZP, IZ, advokátní zákon, exekuční řád, ZŘS, SŘS, správní řád, soudní poplatky, stavební zákon, veřejné rejstříky, AML, GDPR zákon, daně, živnostenský zákon, katastr, Ústava, Listina). Seznam je v `scripts/legal/esbirka-import.mjs` (`ACTS`), `--all` importuje všechny platné předpisy (odhad desítky tisíc předpisů, stovky MB až jednotky GB v databázi).
- **Judikatura: okresní, krajské a vrchní soudy z otevřeného API MSp** (`rozhodnuti.justice.cz/api/opendata`, data od 10/2020, cca 620 tisíc rozhodnutí). Import: `node scripts/legal/justice-import.mjs --from=2020-10 [--max-mb=470]`, hotové dny se přeskakují, pro aktualizaci spouštět např. týdně.
- **Kvůli limitu 500 MB (bezplatný Supabase) je judikatura uložená kompaktně** (migrace 45, tabulka `legal_rulings`, ~0,5 kB na rozhodnutí): bez uloženého tsvectoru (jen index nad výrazem), soud jako číselník `legal_courts`, použitá ustanovení jako `int[]` (kód předpisu * 1000000 + § * 27 + písmeno). Plný text se nestahuje, načítá se z MSp na požádání. Import se sám zastaví nad `--max-mb`.
- NS, NSS a ÚS hromadný zdroj nemají (viz níže).

## Zdroje a licence
| Zdroj | Co | Poznámka |
|---|---|---|
| e-Sbírka, otevřená data (`opendata.eselpoint.gov.cz/datove-sady-esbirka`) | znění předpisů, JSON/JSON-LD, obnova denně | volně ke stažení bez registrace. Soubory: `001PravniAktZneni` (verze), `003PravniAktZneniFragment` (hierarchie, 1,2 GB), `004PravniAktFragment` (texty, 0,5 GB). Data jsou informativní, závazné je znění ve Sbírce. |
| Soudy (NS, NSS, ÚS) | rozhodnutí | **K ověření.** Veřejné vyhledávače (nsoud.cz, vyhledavac.nssoud.cz, nalus.usoud.cz) hromadný export ani licenci jsem nenašel. Je potřeba buď požádat soud o poskytnutí dat (zákon č. 106/1999 Sb.), nebo použít datovou sadu v Národním katalogu otevřených dat. Scraping bez souhlasu nedoporučuji. |

## Provoz
1. Migrace `supabase/migrations/20261203_43_pravni-databaze.sql` (už spuštěná v databázi).
2. Stažení dat do `.cache/esbirka/` (složka je v `.gitignore`), potom `node scripts/legal/esbirka-import.mjs` (importuje znění platné k dnešku, u zákona vymaže a znovu vloží jeho ustanovení). Pro aktualizaci spouštět např. týdně.
3. Čtení je pro všechny přihlášené, zápis jen přes service role (import).

## Upozornění pro advokáta (nutné před spuštěním pro klienty)
- Zákony jsou veřejná data, ale zobrazené znění je informativní: u modulu je upozornění.
- Judikatura: zkontrolovat podmínky užití a anonymizaci u zdroje, než se importuje.
- Komentáře a příručky z ASPI nejsou v databázi a nesmí se přebírat.
