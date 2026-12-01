'use client';

import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Loader2, Megaphone, Plus, Star } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { inputCls, primaryBtn, ghostBtn } from '../situation/caseUi';

// Inzeráty kanceláře: koncipient, advokát, právník, stáž nebo brigáda se zveřejní na Studuj právo (Nabídky práce a Pro studenty).
// Zveřejnění je zdarma a hned (advokáta už ověřila Kancelář Pro v registru ČAK); platí se jen topování: 99 Kč na 14 dní nahoře ve výpisu.
// Platba proběhne na stránce Studuj právo (fakturační údaje a karta), sem se vrátíte a topování uvidíte u inzerátu.
const KINDS = [
    { id: 'koncipient', label: 'Koncipient' }, { id: 'advokat', label: 'Advokát' }, { id: 'pravnik', label: 'Právník' }, { id: 'asistent', label: 'Právní asistent' },
    { id: 'praxe', label: 'Stáž / praxe (studenti)' }, { id: 'brigada', label: 'Brigáda' }, { id: 'jine', label: 'Jiné' },
];
const REGIONS = ['Hlavní město Praha', 'Středočeský kraj', 'Jihočeský kraj', 'Plzeňský kraj', 'Karlovarský kraj', 'Ústecký kraj', 'Liberecký kraj', 'Královéhradecký kraj', 'Pardubický kraj', 'Kraj Vysočina', 'Jihomoravský kraj', 'Olomoucký kraj', 'Zlínský kraj', 'Moravskoslezský kraj'];
const WORKLOADS = ['Plný úvazek', 'Zkrácený úvazek', 'Dohoda o provedení práce / činnosti', 'Spolupráce na živnostenský list', 'Podle dohody'];
const DAYS = [14, 30, 60, 90];

type Offer = { id: number; title: string; employer: string; kind: string; kindLabel: string; workload: string; city: string; region: string; remote: boolean; description: string; contact: string; salaryMin: number | null; salaryMax: number | null; validDays: number; status: string; active: boolean; expiresAt: string | null; featured: boolean; featuredUntil: string | null; rejectReason: string | null; url: string | null };
type State = { offers: Offer[]; feature: { price: number; days: number }; profile?: { employer: string; email: string; city: string } };
type Form = { id: number | null; title: string; employer: string; kind: string; workload: string; city: string; region: string; remote: boolean; description: string; contact: string; salaryMin: string; salaryMax: string; validDays: number; rules: boolean };

const STATUS_ERRORS: Record<number, string> = { 403: 'Inzeráty mohou zadávat advokáti s ověřeným profilem a aktivním předplatným.', 429: 'Máte už hodně aktivních inzerátů. Starší stáhněte, nebo počkejte na vypršení.', 503: 'Studuj právo teď neodpovídá, zkuste to prosím za chvíli.' };
const fmt = (s: string | null) => (s ? new Date(s).toLocaleDateString('cs-CZ') : '');
const empty = (employer: string, contact: string, city: string): Form => ({ id: null, title: '', employer, kind: 'koncipient', workload: '', city, region: '', remote: false, description: '', contact, salaryMin: '', salaryMax: '', validDays: 60, rules: false });

async function call(method: 'GET' | 'POST', body?: unknown) {
    const { data } = await supabase.auth.getSession();
    const res = await fetch('/api/inzeraty', { method, cache: 'no-store', headers: { 'Content-Type': 'application/json', ...(data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const d = (await res.json().catch(() => ({}))) as Partial<State> & { error?: string; fields?: Record<string, string>; url?: string };
    return { ok: res.ok, status: res.status, d };
}

export default function JobAdsCard() {
    const [st, setSt] = useState<State | null>(null);
    const [loadErr, setLoadErr] = useState('');
    const [f, setF] = useState<Form | null>(null);
    const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState('');
    const [msg, setMsg] = useState('');

    useEffect(() => {
        let alive = true;
        void call('GET').then((r) => { if (!alive) return; if (r.ok && r.d.offers) setSt(r.d as State); else setLoadErr(STATUS_ERRORS[r.status] ?? 'Inzeráty se nepodařilo načíst.'); });
        return () => { alive = false; };
    }, []);
    useEffect(() => { if (st && window.location.hash === '#inzeraty') document.getElementById('inzeraty')?.scrollIntoView({ behavior: 'smooth' }); }, [st]);

    const startNew = useCallback(() => { setFieldErr({}); setMsg(''); setF(empty(st?.profile?.employer ?? '', st?.profile?.email ?? '', st?.profile?.city ?? '')); }, [st]);
    const edit = (o: Offer) => { setFieldErr({}); setMsg(''); setF({ id: o.id, title: o.title, employer: o.employer, kind: o.kind, workload: o.workload, city: o.city, region: o.region, remote: o.remote, description: o.description, contact: o.contact, salaryMin: o.salaryMin == null ? '' : String(o.salaryMin), salaryMax: o.salaryMax == null ? '' : String(o.salaryMax), validDays: o.validDays, rules: true }); };

    async function save(e: React.FormEvent) {
        e.preventDefault();
        if (!f) return;
        setBusy('save'); setMsg(''); setFieldErr({});
        const r = await call('POST', { action: 'save', id: f.id, title: f.title, employer: f.employer, kind: f.kind, workload: f.workload, city: f.city, region: f.region, remote: f.remote, description: f.description, contact: f.contact, salaryMin: f.salaryMin, salaryMax: f.salaryMax, validDays: f.validDays, rulesAccepted: f.rules, noDiscrimination: f.rules });
        setBusy('');
        if (!r.ok) { if (r.d.fields) setFieldErr(r.d.fields); setMsg(r.d.fields ? 'Zkontrolujte vyznačená pole.' : STATUS_ERRORS[r.status] ?? 'Uložení se nepodařilo.'); return; }
        setSt((s) => ({ ...(s as State), ...(r.d as State), profile: s?.profile })); setF(null);
        setMsg(f.id ? 'Inzerát je upravený.' : 'Inzerát je zveřejněný na Studuj právo. Chcete víc uchazečů? Topujte ho tlačítkem u inzerátu.');
    }
    async function withdraw(o: Offer) {
        if (!window.confirm(`Stáhnout inzerát „${o.title}“? Z webu zmizí.`)) return;
        setBusy(`w${o.id}`); setMsg('');
        const r = await call('POST', { action: 'withdraw', id: o.id });
        setBusy('');
        if (r.ok) { setSt((s) => ({ ...(s as State), ...(r.d as State), profile: s?.profile })); setMsg('Inzerát je stažený.'); } else setMsg('Stažení se nepodařilo.');
    }
    async function feature(o: Offer) {
        setBusy(`f${o.id}`); setMsg('');
        const r = await call('POST', { action: 'feature', id: o.id });
        setBusy('');
        if (r.ok && r.d.url) { window.open(r.d.url, '_blank', 'noopener'); setMsg('Platbu za topování dokončíte na Studuj právo (nový panel). Po zaplacení se tu u inzerátu objeví „Topováno“; obnovte stránku.'); }
        else setMsg(r.d.error === 'featured' ? 'Inzerát už je topovaný.' : 'Odkaz na topování se nepodařilo vytvořit.');
    }

    const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => (x ? { ...x, [k]: v } : x));
    const err = (k: string) => (fieldErr[k] ? <span className="mt-1 block text-xs font-normal text-rose-700">{fieldErr[k]}</span> : null);
    const price = st?.feature.price ?? 99;

    return (
        <section id="inzeraty" className="rounded-2xl border border-slate-200 bg-white p-5" aria-label="Inzeráty na Studuj právo">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Megaphone size={18} className="text-indigo-800" aria-hidden="true" /> Inzeráty: koncipienti, právníci a stážisté</h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">Zadejte nabídku práce nebo stáže a zobrazí se na Studuj právo v Nabídkách práce, stáže navíc v sekci Pro studenty, kde je čtou studenti a absolventi práv a mohou se k vám rovnou přihlásit. Zveřejnění je zdarma a hned. Topování stojí {price} Kč na 14 dní a inzerát bude ve výpisu nahoře.</p>

            {!st && !loadErr && <p className="mt-3 flex items-center gap-2 text-sm text-slate-500"><Loader2 size={15} className="animate-spin" /> Načítám…</p>}
            {loadErr && <p className="mt-3 text-sm text-rose-700">{loadErr}</p>}
            {st && !f && <div className="mt-3"><button type="button" onClick={startNew} className={primaryBtn}><Plus size={15} /> Přidat inzerát</button></div>}
            {msg && <p className="mt-3 text-sm font-medium text-slate-700" role="status">{msg}</p>}

            {f && (
                <form onSubmit={save} className="mt-4 space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                        <label className="text-sm font-semibold text-slate-800">Název pozice *<input required value={f.title} onChange={(e) => set('title', e.target.value)} maxLength={120} placeholder="např. Koncipient / koncipientka" className={`${inputCls} mt-1`} />{err('title')}</label>
                        <label className="text-sm font-semibold text-slate-800">Typ *<select value={f.kind} onChange={(e) => set('kind', e.target.value)} className={`${inputCls} mt-1`}>{KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select>{err('kind')}</label>
                        <label className="text-sm font-semibold text-slate-800">Kancelář *<input required value={f.employer} onChange={(e) => set('employer', e.target.value)} maxLength={120} className={`${inputCls} mt-1`} />{err('employer')}</label>
                        <label className="text-sm font-semibold text-slate-800">Úvazek<select value={f.workload} onChange={(e) => set('workload', e.target.value)} className={`${inputCls} mt-1`}><option value="">Neuvedeno</option>{WORKLOADS.map((w) => <option key={w}>{w}</option>)}</select>{err('workload')}</label>
                        <label className="text-sm font-semibold text-slate-800">Město<input value={f.city} onChange={(e) => set('city', e.target.value)} maxLength={80} className={`${inputCls} mt-1`} />{err('city')}</label>
                        <label className="text-sm font-semibold text-slate-800">Kraj<select value={f.region} onChange={(e) => set('region', e.target.value)} className={`${inputCls} mt-1`}><option value="">Neuvedeno</option>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select>{err('region')}</label>
                    </div>
                    <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={f.remote} onChange={(e) => set('remote', e.target.checked)} /> Možnost práce na dálku</label>
                    <label className="block text-sm font-semibold text-slate-800">Popis *<textarea required rows={6} value={f.description} onChange={(e) => set('description', e.target.value)} maxLength={4000} placeholder="Náplň práce, požadavky, co nabízíte. Jen prostý text." className={`${inputCls} mt-1`} />{err('description')}</label>
                    <div className="grid gap-3 sm:grid-cols-4">
                        <label className="text-sm font-semibold text-slate-800 sm:col-span-2">Kontakt pro uchazeče (e-mail nebo odkaz) *<input required value={f.contact} onChange={(e) => set('contact', e.target.value)} maxLength={200} className={`${inputCls} mt-1`} />{err('contact')}</label>
                        <label className="text-sm font-semibold text-slate-800">Mzda od (Kč)<input inputMode="numeric" value={f.salaryMin} onChange={(e) => set('salaryMin', e.target.value)} className={`${inputCls} mt-1`} />{err('salaryMin')}</label>
                        <label className="text-sm font-semibold text-slate-800">Mzda do (Kč)<input inputMode="numeric" value={f.salaryMax} onChange={(e) => set('salaryMax', e.target.value)} className={`${inputCls} mt-1`} />{err('salaryMax')}</label>
                    </div>
                    <label className="block max-w-xs text-sm font-semibold text-slate-800">Zobrazovat<select value={f.validDays} onChange={(e) => set('validDays', Number(e.target.value))} className={`${inputCls} mt-1`}>{DAYS.map((d) => <option key={d} value={d}>{d} dní</option>)}</select>{err('validDays')}</label>
                    <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" required checked={f.rules} onChange={(e) => set('rules', e.target.checked)} className="mt-1" /> Souhlasím s pravidly inzerce na Studuj právo a potvrzuji, že nabídka neobsahuje diskriminační požadavky.</label>
                    {err('rulesAccepted')}
                    <div className="flex gap-2"><button type="submit" disabled={busy === 'save'} className={primaryBtn}>{busy === 'save' ? <Loader2 size={15} className="animate-spin" /> : null} {f.id ? 'Uložit změny' : 'Zveřejnit inzerát'}</button><button type="button" onClick={() => setF(null)} className={ghostBtn}>Zrušit</button></div>
                </form>
            )}

            {st && st.offers.length > 0 && (
                <ul className="mt-5 divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {st.offers.map((o) => (
                        <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-slate-900">{o.title} <span className="font-normal text-slate-500">· {o.kindLabel}</span></p>
                                <p className="text-xs text-slate-500">
                                    {o.active ? `Zveřejněno do ${fmt(o.expiresAt)}` : o.status === 'approved' ? 'Platnost vypršela' : o.status === 'rejected' ? `Zamítnuto${o.rejectReason ? `: ${o.rejectReason}` : ''}` : 'Skryto týmem Studuj právo'}
                                    {o.featured && <span className="ml-2 inline-flex items-center gap-1 font-semibold text-amber-700"><Star size={12} aria-hidden="true" /> Topováno do {fmt(o.featuredUntil)}</span>}
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {o.url && <a href={o.url} target="_blank" rel="noopener noreferrer" className={ghostBtn}>Zobrazit <ExternalLink size={13} /></a>}
                                {o.active && !o.featured && <button type="button" disabled={busy === `f${o.id}`} onClick={() => void feature(o)} className={primaryBtn}><Star size={14} /> Topovat za {price} Kč</button>}
                                {o.status !== 'rejected' && <button type="button" onClick={() => edit(o)} className={ghostBtn}>Upravit</button>}
                                <button type="button" disabled={busy === `w${o.id}`} onClick={() => void withdraw(o)} className={ghostBtn}>Stáhnout</button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
