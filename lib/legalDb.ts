// Právní databáze: vyhledávání v zákonech a rozhodnutích (tabulky legal_*), čtení ustanovení po paragrafech.
import { supabase } from './supabase';

export type ProvisionHit = { id: number; act_eli: string; citation: string; act_title: string; section: string; label: string; kind: string; snippet: string; rank: number };
export type DecisionHit = { id: number; court: string; case_no: string; decided_on: string | null; title: string; summary: string; snippet: string; url: string; rank: number };
export type Provision = { id: number; ord: number; depth: number; kind: string; label: string; section: string; text: string };
export type Act = { eli: string; citation: string; title: string; short_name: string; effective_from: string | null };

// Zvýrazněná slova z ts_headline (<b>…</b>) na části textu, aby se nikdy nevkládalo HTML
export type Part = { text: string; hit: boolean };
export function headlineParts(s: string): Part[] {
    const out: Part[] = [];
    for (const piece of s.split(/(<b>.*?<\/b>)/g)) {
        if (!piece) continue;
        if (piece.startsWith('<b>') && piece.endsWith('</b>')) out.push({ text: piece.slice(3, -4), hit: true });
        else out.push({ text: piece.replace(/<[^>]+>/g, ''), hit: false });
    }
    return out;
}

// „§ 2079“, „§2079 občanský zákoník“, „2079 oz“: číslo paragrafu a případný název předpisu
export function parseCitation(q: string): { section: string; actHint: string } | null {
    const m = q.trim().match(/^§\s*(\d+[a-z]?)\s*(.*)$/i);
    if (!m) return null;
    return { section: `§ ${m[1]}`, actHint: m[2].trim().toLowerCase() };
}

const fold = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const ABBR: Record<string, string> = { oz: 'občanský zákoník', osr: 'občanský soudní řád', tr: 'trestní řád', tz: 'trestní zákoník', zp: 'zákoník práce', iz: 'insolvenční zákon', zok: 'zákon o obchodních korporacích', sr: 'správní řád', ssr: 'soudní řád správní' };

export function pickAct(acts: Act[], hint: string): Act | null {
    if (!hint) return null;
    const h = fold(ABBR[hint.replace(/\./g, '')] ?? hint);
    return acts.find((a) => fold(a.short_name).includes(h) || fold(a.title).includes(h) || fold(a.citation).includes(h)) ?? null;
}

export async function loadActs(): Promise<Act[]> {
    const { data } = await supabase.from('legal_acts').select('eli, citation, title, short_name, effective_from').eq('is_repealed', false).order('short_name');
    return (data ?? []) as Act[];
}

// Nejdřív musí být nalezena všechna slova; když je výsledků málo, doplní se výsledky s některým ze slov
export async function searchProvisions(q: string, limit = 30): Promise<ProvisionHit[]> {
    const run = async (p_or: boolean) => {
        const { data, error } = await supabase.rpc('search_legal_provisions', { p_q: q, p_limit: limit, p_or });
        if (error) throw new Error(error.message);
        return (data ?? []) as ProvisionHit[];
    };
    const strict = await run(false);
    if (strict.length >= 5 || q.trim().split(/\s+/).length < 2) return strict;
    const seen = new Set(strict.map((h) => h.id));
    return [...strict, ...(await run(true)).filter((h) => !seen.has(h.id))].slice(0, limit);
}

// Stejný paragraf ve všech předpisech (zadáno „§ 2910“ bez názvu zákona)
export async function findSection(section: string): Promise<ProvisionHit[]> {
    const { data, error } = await supabase.from('legal_provisions').select('id, act_eli, section, kind, text, legal_acts(citation, title)').eq('section', section).eq('kind', 'Paragraf').limit(40);
    if (error) throw new Error(error.message);
    type Row = { id: number; act_eli: string; section: string; kind: string; legal_acts: { citation: string; title: string } | { citation: string; title: string }[] | null };
    return ((data ?? []) as unknown as Row[]).map((r) => {
        const a = Array.isArray(r.legal_acts) ? r.legal_acts[0] : r.legal_acts;
        return { id: r.id, act_eli: r.act_eli, citation: a?.citation ?? '', act_title: a?.title ?? '', section: r.section, label: '', kind: r.kind, snippet: '', rank: 1 };
    });
}

export async function searchDecisions(q: string, court: string | null, limit = 30): Promise<DecisionHit[]> {
    const { data, error } = await supabase.rpc('search_legal_decisions', { p_q: q, p_court: court, p_limit: limit });
    if (error) throw new Error(error.message);
    return (data ?? []) as DecisionHit[];
}

// Celý paragraf (nebo článek): nadpis, odstavce, písmena
export async function loadSection(actEli: string, section: string): Promise<Provision[]> {
    const { data, error } = await supabase.from('legal_provisions').select('id, ord, depth, kind, label, section, text').eq('act_eli', actEli).eq('section', section).order('ord');
    if (error) throw new Error(error.message);
    return (data ?? []) as Provision[];
}

export type DecisionText = { header: string; verdict: string; justification: string; information: string };

// UUID rozhodnutí z odkazu ministerstva (…/finaldoc/<uuid>)
export const decisionUuid = (url: string) => url.match(/finaldoc\/([0-9a-f-]{36})/i)?.[1] ?? '';

export async function loadDecisionText(uuid: string): Promise<DecisionText> {
    const { data } = await supabase.auth.getSession();
    const res = await fetch(`/api/pravo/rozhodnuti?uuid=${encodeURIComponent(uuid)}`, { headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` } });
    if (!res.ok) throw new Error(res.status === 404 ? 'Rozhodnutí se nepodařilo najít.' : 'Rozhodnutí se teď nepodařilo načíst. Zkuste to za chvíli.');
    return res.json() as Promise<DecisionText>;
}

// Rozhodnutí, která citují daný paragraf (např. § 2910 občanského zákoníku)
export async function decisionsCiting(actEli: string, section: string, limit = 15): Promise<DecisionHit[]> {
    const { data: refs, error } = await supabase.from('legal_decision_refs').select('decision_id').eq('act_eli', actEli).eq('section', section).order('decision_id', { ascending: false }).limit(limit);
    if (error) throw new Error(error.message);
    const ids = (refs ?? []).map((r) => r.decision_id as number);
    if (!ids.length) return [];
    const { data } = await supabase.from('legal_decisions').select('id, court, case_no, decided_on, title, summary, url').in('id', ids).order('decided_on', { ascending: false });
    return ((data ?? []) as Omit<DecisionHit, 'snippet' | 'rank'>[]).map((d) => ({ ...d, snippet: '', rank: 1 }));
}
