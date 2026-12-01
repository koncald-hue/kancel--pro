'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, GraduationCap, Loader2, Mail } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { inputCls, primaryBtn, ghostBtn } from '../situation/caseUi';

// Praktikanti ze Studuj právo přímo v Kanceláři: advokát vyplní jen město, ročník, obor a odměnu (údaje kanceláře
// se doplní z ověřeného profilu), hned vidí předvybrané studenty bez jména a kontaktu a jedním klikem projeví zájem.
// Kontakt se tu ukáže, až student souhlasí. Číselníky (města, ročníky, obory) posílá Studuj právo, aby vždy seděly.
type Opt = { id: string; label: string };
type Options = { cities: string[]; years: Opt[]; areas: Opt[] };
type Office = { cities: string[]; years: string[]; areas: string[]; positions: number; pay: string; hours: string; note: string; lastSeenAt: string | null };
type Candidate = { id: string; year: string; faculty: string; cities: string[]; areas: string[]; hours: string; available_from: string | null; about: string; created_at: string; interest: 'pending' | 'accepted' | 'declined' | null; contact: { name: string; email: string; linkedin: string } | null };
type State = { office: Office | null; candidates: Candidate[]; options: Options; profileCities?: string[]; profileCity?: string };

const ERRORS: Record<string, string> = {
    cities: 'Vyberte aspoň jedno město.', years: 'Vyberte aspoň jeden ročník.', pay: 'Uveďte odměnu (např. 180 Kč/h).', paid: 'Výběr je jen pro placené stáže.', terms: 'Potvrďte prosím podmínky.',
    barNumber: 'V profilu chybí evidenční číslo ČAK. Doplňte ho v záložce Účet a fakturace.', address: 'V profilu chybí adresa sídla. Doplňte ji v záložce Účet a fakturace.',
    email: 'V profilu chybí kontaktní e-mail.', firmName: 'V profilu chybí název kanceláře.', contactName: 'V profilu chybí jméno.', ico: 'IČO v profilu nemá 8 číslic.',
};
const STATUS_ERRORS: Record<number, string> = { 403: 'Praktikanty mohou hledat advokáti s ověřeným profilem a aktivním předplatným.', 429: 'Dnes už jste oslovili hodně studentů, zkuste to prosím zítra.', 503: 'Studuj právo teď neodpovídá, zkuste to prosím za chvíli.' };

async function call(method: 'GET' | 'POST', body?: unknown) {
    const { data } = await supabase.auth.getSession();
    const res = await fetch('/api/praktikanti', {
        method, cache: 'no-store',
        headers: { 'Content-Type': 'application/json', ...(data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const d = (await res.json().catch(() => ({}))) as Partial<State> & { error?: string; field?: string; duplicate?: boolean };
    return { ok: res.ok, status: res.status, d };
}

const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleDateString('cs-CZ') : '');

export default function InternsCard() {
    const [st, setSt] = useState<State | null>(null);
    const [loadErr, setLoadErr] = useState('');
    const [editing, setEditing] = useState(false);
    const [f, setF] = useState({ cities: [] as string[], years: [] as string[], areas: [] as string[], positions: '1', pay: '', hours: '', note: '', paid: false, terms: false });
    const [busy, setBusy] = useState('');
    const [msg, setMsg] = useState('');
    const [notes, setNotes] = useState<Record<string, string>>({});
    const [moreCities, setMoreCities] = useState(false);

    const apply = useCallback((r: Awaited<ReturnType<typeof call>>) => {
        if (!r.ok || !r.d.options) { setLoadErr(STATUS_ERRORS[r.status] ?? 'Kandidáty se nepodařilo načíst.'); return; }
        setSt(r.d as State);
        const o = r.d.office;
        if (o) setF((x) => ({ ...x, cities: o.cities, years: o.years, areas: o.areas, positions: String(o.positions), pay: o.pay, hours: o.hours, note: o.note, paid: true, terms: true }));
        // Nová poptávka: město ze sídla v profilu
        else if (r.d.profileCities?.length) setF((x) => ({ ...x, cities: r.d.profileCities ?? [] }));
    }, []);
    useEffect(() => {
        let alive = true;
        void call('GET').then((r) => { if (alive) apply(r); });
        return () => { alive = false; };
    }, [apply]);
    // Odkaz z e-mailu (…/nastaveni#praktikanti) dojede až sem, i když se karta načítá později
    const loaded = Boolean(st);
    useEffect(() => { if (loaded && window.location.hash === '#praktikanti') document.getElementById('praktikanti')?.scrollIntoView({ behavior: 'smooth' }); }, [loaded]);

    async function save(e: React.FormEvent) {
        e.preventDefault();
        setMsg(''); setBusy('save');
        const r = await call('POST', { action: 'save', ...f, positions: Number(f.positions) || 1 });
        setBusy('');
        if (!r.ok) { setMsg(ERRORS[r.d.field ?? ''] ?? STATUS_ERRORS[r.status] ?? 'Uložení se nepodařilo.'); return; }
        setSt(r.d as State); setEditing(false);
        setMsg('Uloženo. Níže vidíte studenty, kteří odpovídají vaší poptávce; o nových vám pošleme e-mail.');
    }

    async function interest(id: string) {
        setMsg(''); setBusy(id);
        const r = await call('POST', { action: 'interest', student: id, message: notes[id] ?? '' });
        setBusy('');
        if (!r.ok) { setMsg(STATUS_ERRORS[r.status] ?? 'Odeslání se nepodařilo.'); return; }
        setSt((s) => (s ? { ...s, candidates: s.candidates.map((c) => (c.id === id ? { ...c, interest: 'pending' } : c)) } : s));
    }

    async function close() {
        if (!window.confirm('Ukončit hledání praktikanta? Kandidáty přestanete vidět; kdykoli můžete začít znovu.')) return;
        setBusy('close');
        const r = await call('POST', { action: 'close' });
        setBusy('');
        if (r.ok) { setSt(r.d as State); setMsg('Hledání je ukončené.'); }
    }

    const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
    const chip = (on: boolean) => `cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold ${on ? 'border-indigo-700 bg-indigo-700 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-400'}`;
    const yearLabel = (id: string) => st?.options.years.find((y) => y.id === id)?.label ?? id;
    const areaLabel = (id: string) => st?.options.areas.find((a) => a.id === id)?.label ?? id;
    const showForm = st && (!st.office || editing);

    return (
        <section id="praktikanti" className="rounded-2xl border border-slate-200 bg-white p-5" aria-label="Praktikanti ze Studuj právo">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><GraduationCap size={18} className="text-indigo-800" aria-hidden="true" /> Praktikanti na placenou stáž</h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">Studenti práv, kteří se na Studuj právo přihlásili o placenou stáž. Vyberete město, ročník a odměnu, údaje kanceláře doplníme z vašeho profilu. Profily jsou bez jména a kontaktu; když kliknete „Mám zájem“, student dostane e-mail a kontakt uvidíte tady, jakmile souhlasí.</p>

            {!st && !loadErr && <p className="mt-3 flex items-center gap-2 text-sm text-slate-500"><Loader2 size={15} className="animate-spin" /> Načítám…</p>}
            {loadErr && <p className="mt-3 text-sm text-rose-700">{loadErr}</p>}

            {showForm && (
                <form onSubmit={save} className="mt-4 space-y-3">
                    <fieldset><legend className="text-sm font-semibold text-slate-800">Kde *</legend>
                        {st.profileCities?.length && !moreCities ? (
                            <p className="mt-1.5 text-sm text-slate-700">{f.cities.join(', ')} <span className="text-slate-500">(podle sídla v profilu)</span> <button type="button" onClick={() => setMoreCities(true)} className="ml-1 cursor-pointer font-semibold text-indigo-800 underline">Přidat další město nebo práci na dálku</button></p>
                        ) : (
                        <>
                        {!st.profileCities?.length && st.profileCity && <p className="mt-1 text-xs text-slate-500">Sídlo v profilu ({st.profileCity}) neodpovídá žádnému městu v nabídce, vyberte nejbližší.</p>}
                        <div className="mt-1.5 flex flex-wrap gap-1.5">{st.options.cities.map((c) => <label key={c} className={chip(f.cities.includes(c))}><input type="checkbox" className="sr-only" checked={f.cities.includes(c)} onChange={() => setF({ ...f, cities: toggle(f.cities, c) })} />{c}</label>)}</div>
                        </>
                        )}
                    </fieldset>
                    <fieldset><legend className="text-sm font-semibold text-slate-800">Ročník *</legend>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">{st.options.years.map((y) => <label key={y.id} className={chip(f.years.includes(y.id))}><input type="checkbox" className="sr-only" checked={f.years.includes(y.id)} onChange={() => setF({ ...f, years: toggle(f.years, y.id) })} />{y.label}</label>)}</div>
                    </fieldset>
                    <fieldset><legend className="text-sm font-semibold text-slate-800">Obory (nevyberete-li, uvidíte všechny)</legend>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">{st.options.areas.map((a) => <label key={a.id} className={chip(f.areas.includes(a.id))}><input type="checkbox" className="sr-only" checked={f.areas.includes(a.id)} onChange={() => setF({ ...f, areas: toggle(f.areas, a.id) })} />{a.label}</label>)}</div>
                    </fieldset>
                    <div className="grid gap-3 sm:grid-cols-3">
                        <label className="text-sm font-semibold text-slate-800">Odměna *<input required value={f.pay} onChange={(e) => setF({ ...f, pay: e.target.value })} maxLength={80} placeholder="např. 180 Kč/h" className={`${inputCls} mt-1`} /></label>
                        <label className="text-sm font-semibold text-slate-800">Rozsah<input value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} maxLength={60} placeholder="např. 15 h týdně" className={`${inputCls} mt-1`} /></label>
                        <label className="text-sm font-semibold text-slate-800">Počet míst<input type="number" min={1} max={50} value={f.positions} onChange={(e) => setF({ ...f, positions: e.target.value })} className={`${inputCls} mt-1`} /></label>
                    </div>
                    <label className="block text-sm font-semibold text-slate-800">Co bude praktikant dělat (uvidí student, když projevíte zájem)<textarea rows={3} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={1000} className={`${inputCls} mt-1`} /></label>
                    <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" checked={f.paid} onChange={(e) => setF({ ...f, paid: e.target.checked })} className="mt-0.5 h-4 w-4 accent-indigo-700" /> Stáž je placená.</label>
                    <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" checked={f.terms} onChange={(e) => setF({ ...f, terms: e.target.checked })} className="mt-0.5 h-4 w-4 accent-indigo-700" /> Kontakty na studenty použijeme jen k jednání o této stáži a nebudeme je předávat dál.</label>
                    <div className="flex flex-wrap gap-2">
                        <button type="submit" disabled={busy === 'save'} className={primaryBtn}>{busy === 'save' && <Loader2 size={15} className="animate-spin" />} {st.office ? 'Uložit poptávku' : 'Zobrazit kandidáty'}</button>
                        {editing && <button type="button" onClick={() => setEditing(false)} className={ghostBtn}>Zrušit</button>}
                    </div>
                </form>
            )}

            {msg && <p role="status" className="mt-3 text-sm text-slate-700">{msg}</p>}

            {st?.office && !editing && (
                <>
                    <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700">
                        <span><strong>Hledáte:</strong> {st.office.cities.join(', ')} · {st.office.years.map(yearLabel).join(', ')}{st.office.areas.length ? ` · ${st.office.areas.map(areaLabel).join(', ')}` : ''} · {st.office.pay}</span>
                        <span className="ml-auto flex gap-2">
                            <button type="button" onClick={() => setEditing(true)} className={ghostBtn}>Upravit</button>
                            <button type="button" onClick={() => void close()} disabled={busy === 'close'} className={ghostBtn}>Ukončit hledání</button>
                        </span>
                    </div>
                    {st.candidates.length === 0
                        ? <p className="mt-4 text-sm text-slate-600">Zatím nikdo neodpovídá. Jakmile se přihlásí vhodný student, pošleme vám e-mail.</p>
                        : (
                            <ul className="mt-4 space-y-3">
                                {st.candidates.map((c) => {
                                    const fresh = st.office?.lastSeenAt && Date.parse(c.created_at) > Date.parse(st.office.lastSeenAt);
                                    return (
                                        <li key={c.id} className="rounded-xl border border-slate-200 p-4">
                                            <p className="text-sm font-bold text-slate-900">{yearLabel(c.year)} · {c.faculty} {fresh && <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Nový</span>}</p>
                                            <p className="mt-0.5 text-xs text-slate-500">{c.cities.join(', ')}{c.areas.length ? ` · ${c.areas.map(areaLabel).join(', ')}` : ''}{c.hours ? ` · ${c.hours}` : ''}{c.available_from ? ` · od ${fmtDate(c.available_from)}` : ''}</p>
                                            <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{c.about}</p>
                                            {c.interest === 'accepted' && c.contact ? (
                                                <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
                                                    <CheckCircle2 size={15} aria-hidden="true" /> <strong>{c.contact.name}</strong>
                                                    <a href={`mailto:${c.contact.email}`} className="inline-flex items-center gap-1 underline"><Mail size={13} /> {c.contact.email}</a>
                                                    {c.contact.linkedin && <a href={c.contact.linkedin} target="_blank" rel="noopener noreferrer" className="underline">LinkedIn</a>}
                                                </p>
                                            ) : c.interest === 'pending' ? <p className="mt-3 text-sm text-slate-600">Zájem odeslán, čekáme na odpověď studenta.</p>
                                                : c.interest === 'declined' ? <p className="mt-3 text-sm text-slate-500">Student tentokrát nemá zájem.</p>
                                                    : (
                                                        <div className="mt-3 flex flex-wrap items-center gap-2">
                                                            <input value={notes[c.id] ?? ''} onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })} maxLength={600} placeholder="Krátký vzkaz studentovi (nepovinné)" className={`${inputCls} min-w-0 flex-1`} />
                                                            <button type="button" onClick={() => void interest(c.id)} disabled={busy === c.id} className={primaryBtn}>{busy === c.id && <Loader2 size={15} className="animate-spin" />} Mám zájem</button>
                                                        </div>
                                                    )}
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                </>
            )}
        </section>
    );
}
