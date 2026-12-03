// Import znění zákonů z otevřených dat e-Sbírky (https://opendata.eselpoint.gov.cz/datove-sady-esbirka).
// Použití: node scripts/legal/esbirka-import.mjs [--all] [--date=2026-12-03] [--dry]
// Bez --all se importuje seznam ACTS níže. Do databáze se ukládá jen znění platné k danému datu.
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { readItems } from './stream.mjs';

const DIR = path.resolve('.cache/esbirka');
const ACTS = {
    '/eli/cz/sb/1993/1': 'Ústava',
    '/eli/cz/sb/1993/2': 'Listina základních práv a svobod',
    '/eli/cz/sb/2012/89': 'občanský zákoník',
    '/eli/cz/sb/2012/90': 'zákon o obchodních korporacích',
    '/eli/cz/sb/1963/99': 'občanský soudní řád',
    '/eli/cz/sb/1961/141': 'trestní řád',
    '/eli/cz/sb/2009/40': 'trestní zákoník',
    '/eli/cz/sb/2006/262': 'zákoník práce',
    '/eli/cz/sb/2006/182': 'insolvenční zákon',
    '/eli/cz/sb/1996/85': 'zákon o advokacii',
    '/eli/cz/sb/2001/120': 'exekuční řád',
    '/eli/cz/sb/2013/292': 'zákon o zvláštních řízeních soudních',
    '/eli/cz/sb/2002/150': 'soudní řád správní',
    '/eli/cz/sb/2004/500': 'správní řád',
    '/eli/cz/sb/1991/549': 'zákon o soudních poplatcích',
    '/eli/cz/sb/2021/283': 'stavební zákon',
    '/eli/cz/sb/2013/304': 'zákon o veřejných rejstřících',
    '/eli/cz/sb/2008/253': 'zákon proti legalizaci výnosů z trestné činnosti',
    '/eli/cz/sb/2019/110': 'zákon o zpracování osobních údajů',
    '/eli/cz/sb/1992/586': 'zákon o daních z příjmů',
    '/eli/cz/sb/2004/235': 'zákon o DPH',
    '/eli/cz/sb/2009/280': 'daňový řád',
    '/eli/cz/sb/1991/455': 'živnostenský zákon',
    '/eli/cz/sb/2013/256': 'zákon o katastru nemovitostí',
};
const args = process.argv.slice(2);
const ALL = args.includes('--all'), DRY = args.includes('--dry');
const DATE = (args.find((a) => a.startsWith('--date=')) ?? '').slice(7) || new Date().toISOString().slice(0, 10);

const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
const db = DRY ? null : createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const eliOf = (iri) => (iri ?? '').replace('esel-esb:', '/');

// 1) platná znění
const versions = new Map(); // znění-dokument-id → info
for await (const z of readItems(path.join(DIR, '001PravniAktZneni.json.gz'))) {
    const act = eliOf(z['akt-iri']);
    if (!ALL && !(act in ACTS)) continue;
    if (z['znění-je-zrušen'] || z['znění-nikdy-nebyl-účinný']) continue;
    const from = z['znění-datum-účinnosti-od'], to = z['znění-datum-účinnosti-do'];
    if (!from || from > DATE || (to && to < DATE)) continue;
    versions.set(z['znění-dokument-id'], { act, citation: z['akt-citace'], title: z['akt-název-vyhlášený'] ?? '', version: z['znění-eli'], from, to });
}
// u každého předpisu jen nejnovější platné znění (jinak by se ustanovení zdvojila)
const best = new Map();
for (const [id, v] of versions) { const b = best.get(v.act); if (!b || v.from > b.v.from || (v.from === b.v.from && id > b.id)) best.set(v.act, { id, v }); }
for (const id of [...versions.keys()]) if (best.get(versions.get(id).act)?.id !== id) versions.delete(id);
console.log(`Platná znění: ${versions.size}`);

// 2) fragmenty znění (hierarchie)
const links = []; // {fid, hex, vid, label, cite}
const need = new Set();
for await (const f of readItems(path.join(DIR, '003PravniAktZneniFragment.json.gz'))) {
    const vid = f['znění-dokument-id'];
    if (!versions.has(vid)) continue;
    const fid = f['právní-akt-fragment']?.['fragment-id'];
    if (fid == null) continue;
    links.push({ fid, vid, hex: f['znění-fragment-hierarchie-hex'] ?? '', path: f['znění-fragment-hierarchie'] ?? '', label: f['znění-fragment-označení-uzlu-text'] ?? '', cite: f['znění-fragment-citace-text'] ?? '' });
    need.add(fid);
}
console.log(`Fragmenty ve znění: ${links.length}`);

// 3) texty a typy fragmentů
const frag = new Map();
for await (const f of readItems(path.join(DIR, '004PravniAktFragment.json.gz'))) {
    const id = f['fragment-id'];
    if (need.has(id)) frag.set(id, { text: f['fragment-text'], kind: f['cis-esb-typ-fragmentu-položka'] });
}
console.log(`Texty: ${frag.size}`);

// 4) sestavení a uložení po zákonech
const byAct = new Map();
for (const l of links) { const a = versions.get(l.vid).act; (byAct.get(a) ?? byAct.set(a, []).get(a)).push(l); }
const pathKey = (p) => p.split('/').filter(Boolean).map(Number);
const cmpPath = (a, b) => { const x = pathKey(a.path), y = pathKey(b.path); for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i]; return x.length - y.length; };
const clean = (t) => t.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
let total = 0;
for (const [act, list] of byAct) {
    const v = [...versions.values()].find((x) => x.act === act);
    list.sort(cmpPath);
    let section = '';
    const rows = [];
    list.forEach((l, i) => {
        const f = frag.get(l.fid);
        if (!f) return;
        const depth = Math.max(0, (l.path.match(/\//g)?.length ?? 2) - 2);
        const heading = /^(Nadpis$|Nadpis_nad|Cast|Hlava|Dil|Oddil|Pododdil|Kapitola|Block_|Priloha|Virtual_)/.test(f.kind ?? '');
        if (f.kind === 'Paragraf' || f.kind === 'Clanek') section = l.label || f.text || section;
        else if (heading) section = '';
        const text = clean(f.text ?? '');
        if (!text) return;
        if (f.kind === 'Paragraf' || f.kind === 'Clanek') { if (!l.label) section = text; }
        rows.push({ act_eli: act, ord: i, depth, kind: f.kind ?? '', label: l.label ?? '', section: f.kind === 'Paragraf' || f.kind === 'Clanek' ? (l.label || text) : section, text });
    });
    total += rows.length;
    console.log(`${v.citation} ${ACTS[act] ?? ''}: ${rows.length} ustanovení`);
    if (DRY) { if (act === '/eli/cz/sb/2012/89') console.log(rows.filter((r) => r.section === '§ 2910')); continue; }
    const { error: e1 } = await db.from('legal_acts').upsert({ eli: act, citation: v.citation, title: v.title, short_name: ACTS[act] ?? '', version_eli: v.version, effective_from: v.from, effective_to: v.to, is_repealed: false, imported_at: new Date().toISOString() });
    if (e1) throw new Error(e1.message);
    const { error: e2 } = await db.from('legal_provisions').delete().eq('act_eli', act);
    if (e2) throw new Error(e2.message);
    for (let i = 0; i < rows.length; i += 500) {
        const { error } = await db.from('legal_provisions').insert(rows.slice(i, i + 500));
        if (error) throw new Error(`${v.citation}: ${error.message}`);
    }
}
console.log(`Hotovo: ${byAct.size} předpisů, ${total} ustanovení (k ${DATE}).`);
