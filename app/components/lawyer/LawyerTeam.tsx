'use client';

import { confirmAction } from '@/lib/confirm';
import Substitutions from './Substitutions';
import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, CreditCard, Loader2, Mail, Trash2, UserPlus, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { startComgatePayment } from '@/lib/payStart';
import { czk } from '@/lib/lawyer';
import { PLANS, type PlanId } from '@/lib/plans';
import { EMPTY_FIRM_PRICES, FIRM_SIZES, traineeSeats, ROLE_HELP, ROLE_LABELS, VERIFICATION_LABEL, canManageFirm, inviteUrl, type FirmRole, type FirmOverview, type FirmPrices, type FirmSize } from '@/lib/firm';
import { ghostBtn, inputCls, primaryBtn } from '../situation/caseUi';
import { useLawyer } from './LawyerGate';

const dateCz = (iso: string | null) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('cs-CZ') : '–');

// Kancelář a tým: vedoucí zakládá kancelář, pořizuje balíček a zve advokáty. Každý člen má vlastní účet a vlastní data.
export default function LawyerTeam() {
    const { userId } = useLawyer();
    const [overview, setOverview] = useState<FirmOverview | null | undefined>(undefined);
    const [recruit, setRecruit] = useState<Record<string, boolean>>({});
    const [prices, setPrices] = useState<FirmPrices>(EMPTY_FIRM_PRICES);
    const [error, setError] = useState('');
    const [msg, setMsg] = useState('');
    const [busy, setBusy] = useState(false);
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [inviteName, setInviteName] = useState('');
    const [inviteTrainee, setInviteTrainee] = useState(false);
    const [size, setSize] = useState<FirmSize>(3);
    const [colleagues, setColleagues] = useState<{ user_id: string; name: string; email: string; role: FirmRole }[]>([]);
    const [copied, setCopied] = useState('');
    const paymentUrl = process.env.NEXT_PUBLIC_LAWYER_PAYMENT_URL ?? '';

    const load = useCallback(async () => {
        const [o, p, c, rf] = await Promise.all([supabase.rpc('firm_overview'), supabase.rpc('firm_prices'), supabase.rpc('firm_colleagues'), supabase.rpc('firm_recruit_flags')]);
        setRecruit(Object.fromEntries(((rf.data ?? []) as { user_id: string; can_recruit: boolean }[]).map((r) => [r.user_id, r.can_recruit])));
        if (!c.error && c.data) setColleagues(c.data as typeof colleagues);
        if (o.error) { setError(/firm_overview|does not exist|find the function/i.test(o.error.message) ? 'Kanceláře ještě nejsou v databázi zapnuté (chybí spuštění souboru firms.sql).' : o.error.message); setOverview(null); return; }
        setError('');
        setOverview((o.data as FirmOverview | null) ?? null);
        if (!p.error && p.data) setPrices(p.data as FirmPrices);
    }, []);

    useEffect(() => {
        let cancelled = false;
        void (async () => { await Promise.resolve(); if (!cancelled) await load(); })();
        return () => { cancelled = true; };
    }, [load]);

    async function run(fn: () => PromiseLike<{ error: { message: string } | null; data?: unknown }>, done?: string) {
        setBusy(true); setMsg('');
        const { error: err } = await fn();
        setBusy(false);
        if (err) { setMsg(err.message); return false; }
        if (done) setMsg(done);
        await load();
        return true;
    }

    async function createFirm() { if (await run(() => supabase.rpc('create_firm', { p_name: name }))) setName(''); }
    async function invite() { if (await run(() => supabase.rpc('invite_firm_member', { p_email: email, p_name: inviteName, p_trainee: inviteTrainee }), 'Pozvánka je vytvořena. Pošlete kolegovi odkaz níže.')) { setEmail(''); setInviteName(''); } }

    async function buy(plan: PlanId) {
        setBusy(true); setMsg('');
        const { data, error: err } = await supabase.rpc('create_firm_order', { p_plan: plan, p_seats: size });
        setBusy(false);
        if (err) { setMsg(err.message); return; }
        const pay = await startComgatePayment(String(data));
        if (pay.redirected) return;
        if (pay.error) { setMsg(pay.error); return; }
        if (paymentUrl) { window.open(`${paymentUrl}${paymentUrl.includes('?') ? '&' : '?'}order=${data}`, '_self'); return; }
        setMsg(`Objednávka ${String(data).slice(0, 8)} je vytvořena. Platební brána se připravuje, po jejím spuštění tu uvidíte tlačítko Zaplatit a přístup se po zaplacení aktivuje všem členům automaticky.`);
    }

    async function copy(token: string) {
        try { await navigator.clipboard.writeText(inviteUrl(token)); setCopied(token); setTimeout(() => setCopied(''), 2000); } catch { setMsg('Odkaz se nepodařilo zkopírovat, označte ho a zkopírujte ručně.'); }
    }

    if (overview === undefined) return <p className="text-sm text-slate-500" role="status">Načítám…</p>;
    const f = overview?.firm;
    const isOwner = f?.role === 'owner';
    const canManage = canManageFirm(f?.role);
    const active = !!f && f.seats > 0 && !!f.until && f.until >= new Date().toISOString().slice(0, 10);
    const usedBy = (trainee: boolean) => (overview?.members ?? []).filter((m) => !!m.trainee === trainee).length + (overview?.invites ?? []).filter((i) => !!i.trainee === trainee).length;
    const used = usedBy(inviteTrainee);
    const capacity = inviteTrainee ? (f?.trainee_seats ?? traineeSeats(f?.seats ?? 0)) : (f?.seats ?? 0);

    return (
        <div className="space-y-5">
            {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{error}</p>}
            {msg && <p role="status" className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-950">{msg}</p>}

            {!error && !f && (
                <section className="rounded-2xl border border-slate-200 bg-white p-6">
                    <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Users size={18} className="text-indigo-700" /> Založit kancelář</h2>
                    <p className="mt-2 text-sm leading-relaxed text-slate-700">Chcete, aby Kancelář používalo více advokátů najednou? Založte kancelář, pořiďte balíček pro 2, 3, 5, 10 nebo 20 advokátů (k tomu místa pro koncipienty zdarma) a pozvěte kolegy. <strong>Každý advokát má vlastní účet, heslo a vlastní data.</strong> Vedoucí kanceláře jeho spisy, klienty ani zprávy nevidí.</p>
                    <div className="mt-4 flex flex-wrap gap-2">
                        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Název kanceláře" maxLength={120} className={`${inputCls} max-w-sm`} aria-label="Název kanceláře" />
                        <button type="button" onClick={() => void createFirm()} disabled={busy || name.trim().length < 2} className={primaryBtn}>Založit kancelář</button>
                    </div>
                    <p className="mt-3 text-xs text-slate-500">Pokud vás kolega už pozval, otevřete odkaz z pozvánky, který vám poslal.</p>
                </section>
            )}

            {f && (
                <section className="rounded-2xl border border-slate-200 bg-white p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                            <h2 className="text-lg font-bold text-slate-900">{f.name}</h2>
                            <p className="mt-1 text-sm text-slate-600">Vaše role: <strong>{ROLE_LABELS[f.role]}</strong>. {ROLE_HELP[f.role]} Vaše spisy a klienty vidíte jen vy.</p>
                        </div>
                        <span className={`rounded-full px-3 py-1 text-xs font-bold ${active ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-700'}`}>{active ? `Balíček pro ${f.seats} do ${dateCz(f.until)}` : 'Bez aktivního balíčku'}</span>
                    </div>
                    {!isOwner && <button type="button" onClick={async () => { if (await confirmAction('Opravdu opustit kancelář? Ztratíte přístup z jejího balíčku. Vaše data zůstanou vaše.')) void run(() => supabase.rpc('leave_firm')); }} disabled={busy} className={`${ghostBtn} mt-4`}>Opustit kancelář</button>}
                </section>
            )}

            {f && !canManage && (
                <section className="rounded-2xl border border-slate-200 bg-white p-6" aria-label="Kolegové">
                    <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Users size={18} className="text-indigo-700" /> Kolegové v kanceláři</h2>
                    <p className="mt-1 text-xs text-slate-500">Vidíte jméno, e-mail a roli kolegů. Členy a pozvánky spravuje vedoucí nebo správce. S kolegy si můžete psát v záložce Chat.</p>
                    <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
                        {colleagues.length === 0 ? <li className="px-4 py-3 text-slate-500">Zatím tu nejsou další členové.</li> : colleagues.map((c) => <li key={c.user_id} className="flex items-center justify-between gap-2 px-4 py-2.5"><span><strong className="text-slate-900">{c.name || c.email}</strong><span className="block text-xs text-slate-500">{c.email}</span></span><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${c.role === 'owner' ? 'bg-indigo-100 text-indigo-900' : c.role === 'admin' ? 'bg-sky-100 text-sky-900' : 'bg-slate-100 text-slate-600'}`}>{ROLE_LABELS[c.role]}</span></li>)}
                    </ul>
                </section>
            )}

            {canManage && (
                <>
                    {isOwner && <section className="rounded-2xl border border-slate-200 bg-white p-6">
                        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><CreditCard size={18} className="text-indigo-700" /> Balíček pro kancelář</h2>
                        <p className="mt-1 text-sm text-slate-600">Platí za celou kancelář. Po zaplacení se přístup aktivuje všem členům. Objednat může vedoucí s vyplněným profilem.</p>
                        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Počet advokátů">
                            {FIRM_SIZES.map((n) => <button key={n} type="button" aria-pressed={size === n} onClick={() => setSize(n)} className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${size === n ? 'border-indigo-600 bg-indigo-50 text-indigo-900' : 'border-slate-300 text-slate-700'}`}>Do {n} advokátů (+{traineeSeats(n)} koncipient{traineeSeats(n) === 1 ? '' : traineeSeats(n) < 5 ? 'i' : 'ů'} zdarma)</button>)}
                        </div>
                        <div className="mt-4 flex flex-wrap gap-3">
                            {PLANS.filter((pl) => prices[size][pl.id] > 0).map((pl, i) => <button key={pl.id} type="button" onClick={() => void buy(pl.id)} disabled={busy} className={i === 0 ? primaryBtn : ghostBtn}>{pl.name} · {czk(prices[size][pl.id])}</button>)}
                            {PLANS.every((pl) => !(prices[size][pl.id] > 0)) && <p className="text-sm text-slate-600">Ceny balíčků budou brzy zveřejněny.</p>}
                        </div>
                    </section>}

                    <section className="rounded-2xl border border-slate-200 bg-white p-6">
                        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><UserPlus size={18} className="text-indigo-700" /> Členové ({overview?.members?.length ?? 0}, z toho {(overview?.members ?? []).filter((m) => m.trainee).length} koncipientů)</h2>
                        <p className="mt-1 text-xs text-slate-500">Vidíte jen jméno, e-mail, stav profilu a stav přístupu. Spisy, klienty, soubory ani zprávy členů nevidíte. Členové spolu mohou šifrovaně chatovat a sdílet spisy v záložce Chat.</p>
                        <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
                            {(overview?.members ?? []).map((m) => (
                                <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                                    <span><strong className="text-slate-900">{m.name || m.email || 'Člen'}</strong><span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-bold ${m.role === 'owner' ? 'bg-indigo-100 text-indigo-900' : m.role === 'admin' ? 'bg-sky-100 text-sky-900' : 'bg-slate-100 text-slate-600'}`}>{ROLE_LABELS[m.role]}</span>{m.trainee && <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">Koncipient</span>}<span className="block text-xs text-slate-500">{m.email} · {VERIFICATION_LABEL[m.verification]}{m.until ? ` · přístup do ${dateCz(m.until)}` : ''}</span></span>
                                    {isOwner && m.role !== 'owner' && <select value={m.role} onChange={(e) => void run(() => supabase.rpc('set_member_role', { p_user: m.user_id, p_role: e.target.value }), 'Role byla změněna.')} aria-label={`Role: ${m.name || m.email}`} className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700"><option value="member">Člen</option><option value="admin">Správce</option></select>}
                                    {m.role === 'member' && f && (f.role === 'owner' || f.role === 'admin') && <label className="flex cursor-pointer items-center gap-1 text-xs text-slate-700" title="Člen uvidí uchazeče o práci a stáže a může o nich rozhodovat. Vedoucí a správci je vidí vždy."><input type="checkbox" checked={!!recruit[m.user_id]} onChange={(e) => void run(() => supabase.rpc('set_member_recruit', { p_user: m.user_id, p_value: e.target.checked }), 'Právo řešit nábor bylo změněno.')} className="accent-indigo-700" /> Smí řešit nábor</label>}
                                    {m.user_id !== userId && m.role !== 'owner' && (isOwner || m.role === 'member') && <button type="button" onClick={async () => { if (await confirmAction('Odebrat člena? Ztratí přístup z balíčku kanceláře, jeho data zůstanou jeho.')) void run(() => supabase.rpc('remove_firm_member', { p_user: m.user_id })); }} disabled={busy} aria-label={`Odebrat ${m.name || m.email}`} className="rounded-lg p-1.5 text-rose-700 hover:bg-rose-50"><Trash2 size={15} /></button>}
                                </li>
                            ))}
                        </ul>

                        {active ? (
                            <div className="mt-5">
                                <p className="text-sm font-semibold text-slate-900">Pozvat {inviteTrainee ? 'koncipienta' : 'advokáta'} {used >= capacity && <span className="font-normal text-slate-500">(všechna místa jsou obsazená)</span>}</p>
                                <div className="mt-2 flex gap-2" role="group" aria-label="Koho zvete">
                                    <button type="button" aria-pressed={!inviteTrainee} onClick={() => setInviteTrainee(false)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${!inviteTrainee ? 'border-indigo-600 bg-indigo-50 text-indigo-900' : 'border-slate-300 text-slate-700'}`}>Advokát ({usedBy(false)} z {f?.seats ?? 0})</button>
                                    <button type="button" aria-pressed={inviteTrainee} onClick={() => setInviteTrainee(true)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${inviteTrainee ? 'border-indigo-600 bg-indigo-50 text-indigo-900' : 'border-slate-300 text-slate-700'}`}>Koncipient zdarma ({usedBy(true)} z {f?.trainee_seats ?? traineeSeats(f?.seats ?? 0)})</button>
                                </div>
                                <div className="mt-2 flex flex-wrap gap-2">
                                    <input value={inviteName} onChange={(e) => setInviteName(e.target.value)} placeholder="Jméno a příjmení kolegy" maxLength={120} className={`${inputCls} max-w-xs`} aria-label="Jméno kolegy" />
                                    <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="e-mail kolegy" className={`${inputCls} max-w-xs`} aria-label="E-mail kolegy" />
                                    <button type="button" onClick={() => void invite()} disabled={busy || inviteName.trim().length < 3 || !email.includes('@') || used >= capacity} className={primaryBtn}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Mail size={16} />} Vytvořit pozvánku</button>
                                </div>
                                <p className="mt-2 text-xs text-slate-500">Pozvánka je odkaz, který kolegovi pošlete sami (e-mailem nebo zprávou). Platí 14 dní, jen pro tento e-mail a jen jednou. Kolega si pod ním vytvoří vlastní účet a heslo.</p>
                            </div>
                        ) : <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Pozvánky půjde vytvářet po zaplacení balíčku.</p>}

                        {(overview?.invites ?? []).length > 0 && (
                            <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
                                {(overview?.invites ?? []).map((i) => (
                                    <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                                        <span><strong className="text-slate-900">{i.name || i.email}</strong><span className="block text-xs text-slate-500">{i.name ? `${i.email} · ` : ''}Čeká na přijetí · platí do {new Date(i.expires_at).toLocaleDateString('cs-CZ')}</span></span>
                                        <span className="flex gap-2">
                                            <button type="button" onClick={() => void copy(i.token)} className={ghostBtn}>{copied === i.token ? <><Check size={14} /> Zkopírováno</> : <><Copy size={14} /> Kopírovat odkaz</>}</button>
                                            <button type="button" onClick={() => void run(() => supabase.rpc('revoke_firm_invite', { p_invite: i.id }), 'Pozvánka byla zrušena.')} disabled={busy} className="rounded-lg p-1.5 text-rose-700 hover:bg-rose-50" aria-label={`Zrušit pozvánku ${i.name || i.email}`}><Trash2 size={15} /></button>
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </>
            )}
            {f && <Substitutions colleagues={colleagues.map((c) => ({ user_id: c.user_id, name: c.name || c.email }))} />}
        </div>
    );
}
