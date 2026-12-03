// Import metadat rozhodnutí okresních, krajských a vrchních soudů z otevřeného API Ministerstva spravedlnosti
// (https://rozhodnuti.justice.cz/api/opendata, popis: github.com/MSPotevrenadata/soudnirozhonduti_api).
// Ukládá spisovou značku, soud, ECLI, předmět řízení, klíčová slova a použitá ustanovení. Plný text se nestahuje, načítá se na požádání (/api/pravo/rozhodnuti).
// Použití: node scripts/legal/justice-import.mjs --from=2025-01 [--to=2026-12] [--max-mb=480]   (opakovatelné, hotové dny se přeskakují)
// --max-mb: import se zastaví, když databáze přeroste tuto velikost (bezplatný tarif Supabase má limit 500 MB, Pro 8 GB)
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const [fy, fm] = (args.from ?? '2025-01').split('-').map(Number);
const [ty, tm] = (args.to ?? new Date().toISOString().slice(0, 7)).split('-').map(Number);
const BASE = 'https://rozhodnuti.justice.cz/api/opendata';
const DONE = '.cache/justice-done.json';
const MAX_MB = Number(args['max-mb'] ?? 480);
const done = new Set(fs.existsSync(DONE) ? JSON.parse(fs.readFileSync(DONE, 'utf8')) : []);

const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, tries = 8) {
    for (let i = 0; i < tries; i++) {
        try { const r = await fetch(url, { headers: { Accept: 'application/json' } }); if (r.status === 404) return null; if (r.ok) return await r.json(); } catch { /* znovu */ }
        await sleep(2000 * (i + 1));
    }
    throw new Error(`Nedostupné: ${url}`);
}

// Předpisy v databázi: „z. č. 89/2012 Sb.“ → /eli/cz/sb/2012/89
const { data: acts } = await db.from('legal_acts').select('eli');
const known = new Set((acts ?? []).map((a) => a.eli));
const refsOf = (list) => {
    const out = new Set();
    for (const t of list ?? []) {
        const m = t.match(/§\s*(\d+[a-z]?)\s+(?:z\.|zák\.)\s*č\.\s*(\d+)\/(\d{4})\s*Sb/i);
        if (!m) continue;
        const eli = `/eli/cz/sb/${m[3]}/${m[2]}`;
        if (known.has(eli)) out.add(`${eli}|§ ${m[1]}`);
    }
    return [...out].map((x) => { const [act_eli, section] = x.split('|'); return { act_eli, section }; });
};

let total = 0;
for (let y = fy; y <= ty; y++) {
    for (let m = y === fy ? fm : 1; m <= (y === ty ? tm : 12); m++) {
        const days = await get(`${BASE}/${y}/${m}`);
        for (const d of days ?? []) {
            const key = d.datum;
            if (done.has(key) && key < new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10)) continue;
            const { data: mb } = await db.rpc('legal_db_size_mb');
            if (typeof mb === 'number' && mb > MAX_MB) { console.log(`Databáze má ${mb} MB (limit ${MAX_MB} MB), import zastaven před ${key}.`); process.exit(0); }
            const day = Number(key.slice(8));
            const rows = [];
            try {
                for (let p = 0; ; p++) {
                    const page = await get(`${BASE}/${y}/${m}/${day}?page=${p}`);
                    if (!page) break;
                    for (const x of page.items) rows.push(x);
                    if (p + 1 >= page.totalPages) break;
                }
            } catch (e) { console.warn(`${key}: přeskočeno (${e.message}), zkusí se při dalším spuštění`); continue; }
            const unique = new Map();
            for (const x of rows) unique.set(`${x.soud}|${x.jednaciCislo}`, x);
            const decisions = [...unique.values()].map((x) => ({
                court: x.soud, case_no: x.jednaciCislo, ecli: x.ecli ?? '', decided_on: x.datumVydani ?? null,
                title: x.predmetRizeni ?? '', keywords: (x.klicovaSlova ?? []).join(', '),
                summary: (x.zminenaUstanoveni ?? []).length ? `Použitá ustanovení: ${[...new Set(x.zminenaUstanoveni.map((s) => s.replace(/\s+/g, ' ').trim()))].join('; ')}` : '',
                url: x.odkaz ?? '', source: 'rozhodnuti.justice.cz',
            }));
            for (let i = 0; i < decisions.length; i += 500) {
                const chunk = decisions.slice(i, i + 500);
                const { data, error } = await db.from('legal_decisions').upsert(chunk, { onConflict: 'court,case_no' }).select('id, court, case_no');
                if (error) throw new Error(error.message);
                const idOf = new Map(data.map((r) => [`${r.court}|${r.case_no}`, r.id]));
                const refs = [];
                for (const x of unique.values()) { const id = idOf.get(`${x.soud}|${x.jednaciCislo}`); if (id) for (const r of refsOf(x.zminenaUstanoveni)) refs.push({ decision_id: id, ...r }); }
                if (refs.length) { const { error: e2 } = await db.from('legal_decision_refs').upsert(refs, { onConflict: 'decision_id,act_eli,section', ignoreDuplicates: true }); if (e2) throw new Error(e2.message); }
            }
            total += decisions.length;
            done.add(key); fs.writeFileSync(DONE, JSON.stringify([...done]));
            console.log(`${key}: ${decisions.length} (celkem ${total})`);
        }
    }
}
console.log(`Hotovo: ${total} rozhodnutí.`);
