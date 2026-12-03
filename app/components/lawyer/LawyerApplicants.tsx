'use client';

import { useEffect, useState } from 'react';
import { FileText, Loader2, Mail, Phone, Trash2, UserCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { confirmAction } from '@/lib/confirm';
import { APPLICANT_STATUS, type Applicant, type ApplicantStatus } from '@/lib/applicants';
import { ghostBtn, inputCls } from '../situation/caseUi';

const STATUSES = Object.keys(APPLICANT_STATUS) as ApplicantStatus[];
const TONE: Record<ApplicantStatus, string> = { new: 'bg-indigo-100 text-indigo-900', invited: 'bg-amber-100 text-amber-900', rejected: 'bg-slate-200 text-slate-700', hired: 'bg-emerald-100 text-emerald-900' };
const date = (iso: string) => new Date(iso).toLocaleDateString('cs-CZ');

// Uchazeči o práci a stáže z inzerátů přes Kancelář Pro. Vidí je zadavatel inzerátu, vedoucí a správci a členové s právem řešit nábor.
export default function LawyerApplicants() {
    const [items, setItems] = useState<Applicant[] | null>(null);
    const [filter, setFilter] = useState<ApplicantStatus | 'all'>('all');
    const [openId, setOpenId] = useState<string | null>(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState('');

    useEffect(() => {
        let alive = true;
        Promise.resolve(supabase.from('job_applicants').select('*').order('created_at', { ascending: false })).then(({ data, error: e }) => {
            if (!alive) return;
            if (e) { setError(/job_applicants|schema cache|does not exist/i.test(e.message) ? 'Uchazeči zatím nejsou v databázi zapnutí (chybí migrace 20261203_44).' : e.message); setItems([]); return; }
            setItems((data ?? []) as Applicant[]);
        });
        return () => { alive = false; };
    }, []);

    async function patch(a: Applicant, change: Partial<Pick<Applicant, 'status' | 'note'>>) {
        setBusy(a.id); setError('');
        const decided = change.status && change.status !== 'new' ? { decided_at: new Date().toISOString() } : {};
        const { error: e } = await supabase.from('job_applicants').update({ ...change, ...decided }).eq('id', a.id);
        setBusy('');
        if (e) { setError(e.message); return; }
        setItems((list) => (list ?? []).map((x) => (x.id === a.id ? { ...x, ...change } : x)));
    }

    async function remove(a: Applicant) {
        if (!(await confirmAction(`Smazat přihlášku uchazeče ${a.name} včetně životopisu? Nejde to vrátit.`, { confirmLabel: 'Smazat' }))) return;
        setBusy(a.id);
        if (a.cv_path) { const { data } = await supabase.auth.getSession(); await fetch(`/api/uchazeci/cv?id=${encodeURIComponent(a.id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` } }).catch(() => {}); }
        const { error: e } = await supabase.from('job_applicants').delete().eq('id', a.id);
        setBusy('');
        if (e) { setError(e.message); return; }
        setItems((list) => (list ?? []).filter((x) => x.id !== a.id));
    }

    async function cv(a: Applicant) {
        setBusy(a.id); setError('');
        try {
            const { data } = await supabase.auth.getSession();
            const res = await fetch(`/api/uchazeci/cv?id=${encodeURIComponent(a.id)}`, { headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` } });
            const d = await res.json().catch(() => ({}));
            if (!res.ok || !d.url) throw new Error('Životopis se nepodařilo otevřít.');
            window.open(d.url as string, '_blank', 'noopener');
        } catch (e) { setError((e as Error).message); } finally { setBusy(''); }
    }

    const shown = (items ?? []).filter((a) => filter === 'all' || a.status === filter);
    return (
        <div className="mx-auto max-w-4xl space-y-4">
            <div>
                <h1 className="flex items-center gap-2 font-serif text-2xl font-bold text-slate-900"><UserCheck size={22} aria-hidden="true" /> Uchazeči</h1>
                <p className="mt-1 text-sm text-slate-600">Přihlášky na nabídky práce a stáží, které jste zadali přes Kancelář Pro. Údaje uchazečů se nikam neposílají e-mailem. Přihlášky se po 6 měsících automaticky mažou.</p>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filtr stavu">
                {(['all', ...STATUSES] as const).map((s) => (
                    <button key={s} type="button" aria-pressed={filter === s} onClick={() => setFilter(s)} className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold ${filter === s ? 'border-indigo-600 bg-indigo-50 text-indigo-900' : 'border-slate-300 text-slate-700 hover:border-indigo-400'}`}>
                        {s === 'all' ? 'Všichni' : APPLICANT_STATUS[s]}{items ? ` (${s === 'all' ? items.length : items.filter((a) => a.status === s).length})` : ''}
                    </button>
                ))}
            </div>
            {error && <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
            {items === null ? <Loader2 className="animate-spin" size={20} /> : shown.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">Zatím tu nikdo není. Přihlášky se objeví, jakmile se někdo ozve na váš inzerát na Studuj právo.</p>
            ) : (
                <ul className="space-y-2">
                    {shown.map((a) => (
                        <li key={a.id} className="rounded-xl border border-slate-200 bg-white p-4">
                            <button type="button" onClick={() => setOpenId(openId === a.id ? null : a.id)} className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 text-left" aria-expanded={openId === a.id}>
                                <span><strong className="text-slate-900">{a.name}</strong> <span className="text-xs text-slate-500">· {a.offer_title || 'nabídka'} · {date(a.created_at)}</span></span>
                                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${TONE[a.status]}`}>{APPLICANT_STATUS[a.status]}</span>
                            </button>
                            {openId === a.id && (
                                <div className="mt-3 space-y-3 border-t border-slate-100 pt-3 text-sm">
                                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-700">
                                        {a.email && <a href={`mailto:${a.email}`} className="inline-flex items-center gap-1 text-indigo-800 underline"><Mail size={14} /> {a.email}</a>}
                                        {a.phone && <a href={`tel:${a.phone.replace(/\s/g, '')}`} className="inline-flex items-center gap-1 text-indigo-800 underline"><Phone size={14} /> {a.phone}</a>}
                                    </div>
                                    <p className="whitespace-pre-line rounded-lg bg-slate-50 p-3 leading-relaxed text-slate-800">{a.message}</p>
                                    <div className="flex flex-wrap items-center gap-2">
                                        {a.cv_path && <button type="button" onClick={() => void cv(a)} disabled={busy === a.id} className={ghostBtn}><FileText size={14} /> Životopis ({a.cv_name})</button>}
                                        {STATUSES.map((s) => <button key={s} type="button" disabled={busy === a.id || a.status === s} onClick={() => void patch(a, { status: s })} className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:opacity-40 ${a.status === s ? 'border-indigo-600 bg-indigo-50 text-indigo-900' : 'border-slate-300 text-slate-700 hover:border-indigo-400'}`}>{APPLICANT_STATUS[s]}</button>)}
                                    </div>
                                    <label className="block text-xs font-semibold text-slate-600">Poznámka (vidí ji jen kancelář)
                                        <textarea defaultValue={a.note} rows={2} maxLength={4000} onBlur={(e) => { if (e.target.value !== a.note) void patch(a, { note: e.target.value }); }} className={inputCls} />
                                    </label>
                                    <div className="flex items-center justify-between text-xs text-slate-500">
                                        <span>Souhlas se zpracováním udělen {date(a.consent_at)}. Smaže se {date(a.expires_at)}.</span>
                                        <button type="button" onClick={() => void remove(a)} disabled={busy === a.id} className="inline-flex cursor-pointer items-center gap-1 font-semibold text-rose-700"><Trash2 size={13} /> Smazat</button>
                                    </div>
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
