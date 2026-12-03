// Import metadat rozhodnutí okresních, krajských a vrchních soudů z otevřeného API Ministerstva spravedlnosti
// (https://rozhodnuti.justice.cz/api/opendata, popis: github.com/MSPotevrenadata/soudnirozhonduti_api).
// Ukládá kompaktně (tabulka legal_rulings, ~0,5 kB na rozhodnutí): spisovou značku, soud, ECLI, předmět řízení, klíčová slova a použitá ustanovení. Plný text se nestahuje, načítá se na požádání (/api/pravo/rozhodnuti).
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

// Předpisy v databázi: „§ 2910a z. č. 89/2012 Sb.“ → kód předpisu * 1000000 + 2910 * 27 + 1 (viz legal_ref v migraci 45)
const { data: acts } = await db.from('legal_acts').select('eli, code');
const codeOf = new Map((acts ?? []).map((a) => [a.eli, a.code]));
const refsOf = (list) => {
    const out = new Set();
    for (const t of list ?? []) {
        const m = t.match(/§\s*(\d+)\s*([a-z]?)\s+(?:z\.|zák\.)\s*č\.\s*(\d+)\/(\d{4})\s*Sb/i);
        if (!m || Number(m[1]) >= 37000) continue;
        const code = codeOf.get(`/eli/cz/sb/${m[4]}/${m[3]}`);
        if (code) out.add(code * 1_000_000 + Number(m[1]) * 27 + (m[2] ? m[2].toLowerCase().charCodeAt(0) - 96 : 0));
    }
    return [...out].sort((a, b) => a - b);
};
// Soudy jako číselník (legal_courts)
const { data: courtRows } = await db.from('legal_courts').select('id, name');
const courtId = new Map((courtRows ?? []).map((c) => [c.name, c.id]));
async function courtsFor(names) {
    const missing = [...new Set(names)].filter((n) => !courtId.has(n));
    if (missing.length) {
        const { data, error } = await db.from('legal_courts').upsert(missing.map((name) => ({ name })), { onConflict: 'name' }).select('id, name');
        if (error) throw new Error(error.message);
        for (const c of data) courtId.set(c.name, c.id);
    }
}
const uuidOf = (url) => String(url ?? '').match(/finaldoc\/([0-9a-f-]{36})/i)?.[1] ?? null;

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
            for (const x of rows) { const doc = uuidOf(x.odkaz); if (doc) unique.set(doc, x); }
            await courtsFor([...unique.values()].map((x) => x.soud || '(nezadán)'));
            const decisions = [...unique.entries()].map(([doc, x]) => ({
                doc, court: courtId.get(x.soud || '(nezadán)'), case_no: x.jednaciCislo ?? '', ecli: x.ecli ?? '', decided_on: /^\d{4}-\d{2}-\d{2}/.test(String(x.datumVydani ?? '')) ? String(x.datumVydani).slice(0, 10) : null,
                title: x.predmetRizeni ?? '', keywords: (x.klicovaSlova ?? []).join(', '), refs: refsOf(x.zminenaUstanoveni),
            }));
            for (let i = 0; i < decisions.length; i += 1000) {
                const { error } = await db.from('legal_rulings').upsert(decisions.slice(i, i + 1000), { onConflict: 'doc' });
                if (error) throw new Error(error.message);
            }
            total += decisions.length;
            done.add(key); fs.writeFileSync(DONE, JSON.stringify([...done]));
            console.log(`${key}: ${decisions.length} (celkem ${total})`);
        }
    }
}
console.log(`Hotovo: ${total} rozhodnutí.`);
