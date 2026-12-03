'use client';

import { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, Gavel, Loader2, Scale, Search } from 'lucide-react';
import { decisionUuid, decisionsCiting, findSection, headlineParts, loadActs, loadDecisionText, loadSection, parseCitation, pickAct, searchDecisions, searchProvisions, type Act, type DecisionHit, type DecisionText, type Part, type Provision, type ProvisionHit } from '@/lib/legalDb';
import { inputCls, primaryBtn } from '../situation/caseUi';

type Tab = 'zakony' | 'judikatura';
type Open = { act: Act | { eli: string; citation: string; title: string }; section: string } | null;

function Snippet({ s }: { s: string }) {
    const parts: Part[] = headlineParts(s);
    return <p className="mt-1 text-sm leading-relaxed text-slate-700">{parts.map((p, i) => p.hit ? <mark key={i} className="rounded bg-amber-100 px-0.5 text-slate-900">{p.text}</mark> : <span key={i}>{p.text}</span>)}</p>;
}

function DecisionCard({ d }: { d: DecisionHit }) {
    const [text, setText] = useState<DecisionText | null>(null);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState('');
    const uuid = decisionUuid(d.url);
    async function toggle() {
        if (text) { setText(null); return; }
        setBusy(true); setErr('');
        try { setText(await loadDecisionText(uuid)); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
    }
    return (
        <li className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-xs font-semibold text-indigo-900">{d.court} · {d.case_no}{d.decided_on ? ` · ${new Date(`${d.decided_on}T12:00:00`).toLocaleDateString('cs-CZ')}` : ''}</p>
            {d.title && <p className="mt-0.5 text-sm font-semibold text-slate-900">{d.title}</p>}
            {d.snippet ? <Snippet s={d.snippet} /> : d.summary ? <p className="mt-1 text-xs text-slate-600">{d.summary}</p> : null}
            {uuid && <button type="button" onClick={() => void toggle()} disabled={busy} className="mt-1.5 inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-indigo-800 underline">{busy && <Loader2 size={12} className="animate-spin" />}{text ? 'Skrýt text' : 'Zobrazit text rozhodnutí'}</button>}
            {err && <p className="mt-1 text-xs text-rose-700" role="alert">{err}</p>}
            {text && (
                <div className="mt-2 max-h-96 space-y-3 overflow-y-auto rounded-lg bg-slate-50 p-3 text-sm leading-relaxed text-slate-800">
                    {[text.header, text.verdict, text.justification, text.information].filter(Boolean).map((t, i) => <p key={i} className="whitespace-pre-line">{t}</p>)}
                    <p className="text-[11px] text-slate-500">Zdroj: rozhodnuti.justice.cz (anonymizovaná veřejná verze).</p>
                </div>
            )}
        </li>
    );
}

// Právní databáze: fulltext v zákonech (znění platné dnes) a v rozhodnutích soudů, čtení po paragrafech
export default function LawyerLegalDb() {
    const [tab, setTab] = useState<Tab>('zakony');
    const [q, setQ] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [acts, setActs] = useState<Act[]>([]);
    const [hits, setHits] = useState<ProvisionHit[] | null>(null);
    const [decisions, setDecisions] = useState<DecisionHit[] | null>(null);
    const [court, setCourt] = useState('');
    const [open, setOpen] = useState<Open>(null);
    const [rows, setRows] = useState<Provision[] | null>(null);
    const [citing, setCiting] = useState<DecisionHit[]>([]);

    useEffect(() => { loadActs().then(setActs).catch(() => {}); }, []);

    async function show(o: NonNullable<Open>) {
        setOpen(o); setRows(null); setCiting([]); setError('');
        try { setRows(await loadSection(o.act.eli, o.section)); } catch (e) { setError((e as Error).message); }
        decisionsCiting(o.act.eli, o.section).then(setCiting).catch(() => {});
    }

    async function run(e?: React.FormEvent) {
        e?.preventDefault();
        const text = q.trim();
        if (text.length < 2) return;
        setBusy(true); setError(''); setOpen(null);
        try {
            if (tab === 'zakony') {
                const cite = parseCitation(text);
                const act = cite ? pickAct(acts, cite.actHint) : null;
                if (cite && act) { await show({ act, section: cite.section }); setHits(null); }
                else if (cite) setHits(await findSection(cite.section));
                else setHits(await searchProvisions(text));
            } else setDecisions(await searchDecisions(text, court || null));
        } catch (err) {
            const m = (err as Error).message;
            setError(/legal_|schema cache|does not exist/i.test(m) ? 'Právní databáze zatím není v této databázi zapnutá (chybí migrace 20261203_43).' : m);
        } finally { setBusy(false); }
    }

    return (
        <div className="mx-auto max-w-4xl space-y-4">
            <div>
                <h1 className="flex items-center gap-2 font-serif text-2xl font-bold text-slate-900"><Scale size={22} aria-hidden="true" /> Právní databáze</h1>
                <p className="mt-1 text-sm text-slate-600">Zákony ve znění platném dnes ({acts.length || '…'} předpisů) a rozhodnutí soudů. Můžete hledat slovy (<em>promlčení pohledávky</em>) nebo zadat paragraf (<em>§ 2910 oz</em>).</p>
            </div>
            <div className="flex gap-2" role="tablist">
                {([['zakony', 'Zákony', BookOpen], ['judikatura', 'Judikatura', Gavel]] as const).map(([id, name, Icon]) => (
                    <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { setTab(id); setOpen(null); setError(''); }} className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-semibold ${tab === id ? 'border-indigo-700 bg-indigo-50 text-indigo-900' : 'border-slate-300 text-slate-700 hover:border-indigo-400'}`}><Icon size={15} aria-hidden="true" /> {name}</button>
                ))}
            </div>
            <form onSubmit={run} className="flex flex-wrap gap-2">
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === 'zakony' ? 'Hledat v zákonech nebo zadat § 2079 oz' : 'Hledat v rozhodnutích: téma, spisová značka'} className={`${inputCls} min-w-0 flex-1`} aria-label="Hledaný text" />
                {tab === 'judikatura' && (
                    <select value={court} onChange={(e) => setCourt(e.target.value)} className={inputCls + ' w-auto'} aria-label="Soud">
                        <option value="">Všechny soudy</option><option value="Okresní soud">Okresní soudy</option><option value="Krajský soud">Krajské soudy</option><option value="Vrchní soud">Vrchní soudy</option><option value="Městský soud">Městské soudy</option>
                    </select>
                )}
                <button type="submit" disabled={busy || q.trim().length < 2} className={primaryBtn}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />} Hledat</button>
            </form>
            {error && <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}

            {open && (
                <section className="rounded-xl border border-slate-200 bg-white p-4" aria-label="Ustanovení">
                    <button type="button" onClick={() => setOpen(null)} className="mb-2 inline-flex cursor-pointer items-center gap-1 text-sm font-semibold text-indigo-800"><ArrowLeft size={14} /> Zpět na výsledky</button>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{open.act.citation} · {open.act.title}</p>
                    <h2 className="mt-1 font-serif text-xl font-bold text-slate-900">{open.section}</h2>
                    {rows === null ? <Loader2 className="mt-3 animate-spin" size={18} /> : rows.length === 0
                        ? <p className="mt-3 text-sm text-slate-600">Tento paragraf se v databázi nenašel.</p>
                        : <div className="mt-3 space-y-2 text-sm leading-relaxed text-slate-800">{rows.filter((r) => r.kind !== 'Paragraf').map((r) => <p key={r.id} style={{ paddingLeft: `${Math.max(0, r.depth - 2) * 14}px` }}>{r.label && <span className="mr-1 font-semibold">{r.label}</span>}{r.text}</p>)}</div>}
                    {citing.length > 0 && (
                        <div className="mt-5 border-t border-slate-200 pt-3">
                            <h3 className="text-sm font-bold text-slate-900">Nejnovější rozhodnutí, která tento paragraf uvádějí</h3>
                            <ul className="mt-2 space-y-2">{citing.map((d) => <DecisionCard key={d.id} d={d} />)}</ul>
                        </div>
                    )}
                    <p className="mt-4 text-[11px] text-slate-500">Zdroj: e-Sbírka (otevřená data), informativní znění. Pro právní jednání ověřte v oficiální sbírce.</p>
                </section>
            )}

            {!open && tab === 'zakony' && hits && (
                hits.length === 0 ? <p className="text-sm text-slate-600">Nic nenalezeno.</p> : (
                    <ul className="space-y-2">
                        {hits.map((h) => (
                            <li key={h.id}>
                                <button type="button" onClick={() => show({ act: { eli: h.act_eli, citation: h.citation, title: h.act_title }, section: h.section || '' })} className="block w-full cursor-pointer rounded-xl border border-slate-200 bg-white p-3 text-left hover:border-indigo-400">
                                    <span className="text-xs font-semibold text-indigo-900">{h.act_title} <span className="font-normal text-slate-500">({h.citation})</span> {h.section && <span className="ml-1">{h.section}</span>}{h.label && <span> {h.label}</span>}</span>
                                    {h.snippet && <Snippet s={h.snippet} />}
                                </button>
                            </li>
                        ))}
                    </ul>
                )
            )}

            {!open && tab === 'judikatura' && decisions && (
                decisions.length === 0 ? <p className="text-sm text-slate-600">Nic nenalezeno. Judikatura se do databáze teprve doplňuje.</p> : (
                    <ul className="space-y-2">
                        {decisions.map((d) => <DecisionCard key={d.id} d={d} />)}
                    </ul>
                )
            )}
        </div>
    );
}
