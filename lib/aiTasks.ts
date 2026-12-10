// Zpracování odpovědí AI pro konkrétní úkoly. Zásada: AI jen navrhuje a její výstup se ověřuje proti podkladům.
// Co se ověřit nedá (citát, který v dokumentu není; datum v nesmyslném tvaru), se zahodí nebo označí ke kontrole.
import type { Candidate, Trigger } from './lhutyExtract';
import type { Unit } from './lhuty';

const parse = (answer: string): Record<string, unknown> | null => {
    const m = answer.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try { const j = JSON.parse(m[0]); return j && typeof j === 'object' ? j as Record<string, unknown> : null; } catch { return null; }
};
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const iso = (v: unknown) => { const s = str(v, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`)) ? s : null; };
const arr = (v: unknown) => (Array.isArray(v) ? v : []) as Record<string, unknown>[];
// Srovnání bez ohledu na mezery, zalomení, uvozovky a pomlčky (OCR a AI je mění)
export const normQuote = (t: string) => t.normalize('NFC').replace(/[„“”"'‚‘’]/g, '').replace(/[‐-―]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();

// Zápis z jednání: shrnutí do chronologie a návrhy úkolů
export type MeetingProposal = { title: string; body: string; tasks: { title: string; due: string | null }[] };
export function parseMeeting(answer: string): MeetingProposal | null {
    const j = parse(answer);
    if (!j) return null;
    const body = str(j.zapis, 6000);
    if (!body) return null;
    return { title: str(j.nadpis, 140) || 'Jednání s klientem', body, tasks: arr(j.ukoly).map((u) => ({ title: str(u?.nazev, 200), due: iso(u?.termin) })).filter((u) => u.title).slice(0, 15) };
}

// Lhůty navržené AI: projdou jen ty, jejichž citát v dokumentu skutečně je. Vždy jako „střední jistota“, nikdy předvybrané.
const UNITS: Unit[] = ['den', 'tyden', 'mesic', 'rok'];
const TRIGGERS: Trigger[] = ['doruceni', 'pravni_moc', 'vyhlaseni', 'zverejneni', 'neuveden'];
export function parseAiDeadlines(answer: string, sourceText: string, source: string): { accepted: Candidate[]; rejected: number } {
    const j = parse(answer);
    const doc = normQuote(sourceText);
    const accepted: Candidate[] = []; let rejected = 0;
    arr(j?.lhuty).slice(0, 12).forEach((l, i) => {
        const quote = str(l?.citat, 600);
        const n = Number(l?.pocet);
        const unit = UNITS.find((u) => u === l?.jednotka);
        const date = iso(l?.datum);
        const relative = Number.isInteger(n) && n > 0 && n <= 3650 && !!unit;
        if (quote.length < 15 || !doc.includes(normQuote(quote)) || (!relative && !date)) { rejected += 1; return; }
        accepted.push({
            id: `ai#${source}#${i}`, label: str(l?.nazev, 120) || 'Lhůta z dokumentu', kind: relative ? 'relativni' : 'absolutni',
            ...(relative ? { n, unit } : { date: date! }), trigger: TRIGGERS.find((t) => t === l?.od) ?? 'neuveden', quote, confidence: 'stredni',
            warnings: ['Navrhla AI (citát v dokumentu ověřen). Zkontrolujte počátek a výpočet lhůty.'], source,
        });
    });
    return { accepted, rejected };
}

// Pohledávky pro EPR: převedou se na tabulku se stejnými sloupci jako ruční import, kontroly pak udělá lib/epr.ts
export const EPR_HEADERS = ['Dlužník', 'Adresa', 'IČO nebo RČ', 'Jistina', 'Splatnost', 'Číslo faktury', 'Poznámka'];
export function parseEprClaims(answer: string): string[][] {
    const j = parse(answer);
    return arr(j?.pohledavky).slice(0, 50).map((p) => {
        const amount = typeof p?.jistina === 'number' ? p.jistina : Number(String(p?.jistina ?? '').replace(/\s/g, '').replace(',', '.'));
        const due = iso(p?.splatnost);
        return [str(p?.dluznik, 200), str(p?.adresa, 300), str(p?.ico_rc, 20), Number.isFinite(amount) && amount > 0 ? String(amount) : '', due ? `${Number(due.slice(8))}. ${Number(due.slice(5, 7))}. ${due.slice(0, 4)}` : '', str(p?.faktura, 60), str(p?.poznamka, 300)];
    }).filter((r) => r[0] || r[3]);
}
