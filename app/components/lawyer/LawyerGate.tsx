'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { Briefcase, CalendarClock, Clock, CreditCard, Loader2, MessagesSquare, ShieldCheck } from 'lucide-react';
import { useAuth } from '../site/AuthContext';
import { hasLawyerAccess, hasProfile, requestPaid, startTrial, TRIAL_DAYS, useLawyerAccess, type LawyerAccess } from '@/lib/lawyer';
import BuyPlans from './BuyPlans';
import { BUY_FLAG } from '@/lib/buyFlag';
import { ghostBtn, primaryBtn } from '../situation/caseUi';
import Onboarding from './Onboarding';
import { onboardingComplete } from '@/lib/onboarding';
import AuthForm from '../site/AuthForm';
import MfaChallenge from './MfaChallenge';
import MfaRequired from './MfaRequired';
import { useMfaState } from '@/lib/mfa';
import { LogoSvg } from '@/lib/logo';
import { captureFoundingCode, FOUNDING_KEY, forgetFoundingCode, redeemFoundingCode } from '@/lib/foundingCode';
import { captureReferralCode, claimReferral, forgetReferralCode, REFERRAL_TRIAL_DAYS } from '@/lib/referral';

const LawyerContext = createContext<{ access: LawyerAccess; userId: string; locked?: boolean } | null>(null);
export const useLawyer = () => { const ctx = useContext(LawyerContext); if (!ctx) throw new Error('useLawyer mimo LawyerGate'); return ctx; };

const Box = ({ children }: { children: React.ReactNode }) => <div className="mx-auto max-w-xl px-4 py-16 text-center">{children}</div>;

// Ochrana pracovního prostoru: přihlášení, zkušební přístup nebo koupě předplatného; bez platného přístupu platební zeď
export default function LawyerGate({ children, allowExpired = false }: { children: React.ReactNode; allowExpired?: boolean }) {
    const { account, authReady, isStaff, logout } = useAuth();
    const [version, setVersion] = useState(0);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const state = useLawyerAccess(account?.id, version);
    const [mfaVersion, setMfaVersion] = useState(0);
    const mfa = useMfaState(account?.id, mfaVersion);
    // Kód zakládající kanceláře z odkazu (?kod=…): přežije registraci i potvrzení e-mailu
    const [code, setCode] = useState('');
    const [codeOpen, setCodeOpen] = useState(false);
    // Doporučení od kolegy (?doporuceni=…): zkušební doba 30 dní místo 14
    const [refCode, setRefCode] = useState('');
    useEffect(() => { const id = setTimeout(() => { setCode(captureFoundingCode()); setRefCode(captureReferralCode()); }, 0); return () => clearTimeout(id); }, []);
    // Kdo už má zkušební přístup a přijde s kódem, tomu se přístup prodlouží rovnou
    const trialAccess = state.access?.status === 'trial' || state.access?.status === 'expired' ? state.access : null;
    useEffect(() => {
        if (!code || !trialAccess || !account) return;
        let alive = true;
        void redeemFoundingCode(code).then((r) => { if (!alive) return; forgetFoundingCode(); setCode(''); if ('until' in r) setVersion((v) => v + 1); });
        return () => { alive = false; };
    }, [code, trialAccess, account]);
    // Kdo už zkušební přístup má a přijde přes doporučení, tomu se doporučení uplatní rovnou (databáze hlídá, že jen jednou)
    const onTrial = state.access?.status === 'trial';
    useEffect(() => {
        if (!refCode || code || !onTrial || !account) return;
        let alive = true;
        void claimReferral(refCode).then((ok) => { if (!alive) return; forgetReferralCode(); setRefCode(''); if (ok) setVersion((v) => v + 1); });
        return () => { alive = false; };
    }, [refCode, code, onTrial, account]);

    if (!authReady || state.loading || (account && mfa.loading)) return <p className="mx-auto max-w-4xl px-4 py-12 text-sm text-slate-500" role="status">Načítám…</p>;
    if (!account) {
        return (
            <div className="min-h-screen bg-gradient-to-b from-indigo-50 via-white to-white">
                <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-5 sm:px-6">
                    <Link href="/" className="flex items-center gap-2.5 font-bold text-slate-900"><LogoSvg size={32} radius={8} /> Kancelář Pro</Link>
                    <Link href="/" className="text-sm font-semibold text-slate-600 hover:text-slate-900">← Zpět na úvodní stránku</Link>
                </header>
                <main className="mx-auto grid max-w-5xl items-center gap-10 px-4 pb-16 pt-6 sm:px-6 md:grid-cols-2 md:pt-14">
                    <div>
                        <h1 className="text-3xl font-bold leading-tight tracking-tight text-slate-900 sm:text-4xl">Vítejte v Kanceláři</h1>
                        <p className="mt-3 text-base leading-relaxed text-slate-600">{code ? 'Založte si účet a váš kód zakládající kanceláře vám odemkne kancelář pro až 5 advokátů na 3 měsíce zdarma, bez karty a bez závazku.' : refCode ? `Kancelář Pro vám doporučil kolega: založte si účet a vyzkoušejte ji ${REFERRAL_TRIAL_DAYS} dní zdarma, bez karty a bez závazku.` : 'Přihlaste se do svého pracovního prostoru, nebo si založte účet a vyzkoušejte ho 14 dní zdarma.'}</p>
                        <ul className="mt-7 space-y-4 text-sm text-slate-700">
                            {([[CalendarClock, 'Lhůty a spisy', 'Hlídání lhůt, spisů, klientů, výkazy a vyúčtování na jednom místě.'], [MessagesSquare, 'Šifrovaný chat kanceláře', 'Zprávy, soubory i celé spisy mezi kolegy, čitelné jen pro vás.'], [ShieldCheck, 'Vaše data jsou jen vaše', 'Každý advokát vidí jen svá data. Zprávy s klienty a chat kanceláře jsou šifrované tak, že je nepřečte ani provozovatel.']] as const).map(([Icon, title, text]) => (
                                <li key={title} className="flex gap-3"><span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700"><Icon size={18} aria-hidden="true" /></span><span><strong className="block text-slate-900">{title}</strong>{text}</span></li>
                            ))}
                        </ul>
                    </div>
                    <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-200/60 sm:p-8">
                        <h2 className="text-xl font-bold text-slate-900">Přihlášení</h2>
                        <p className="mb-5 mt-1 text-sm text-slate-500">Zadejte e-mail a heslo ke svému účtu.</p>
                        <AuthForm idPrefix="gate" />
                    </div>
                </main>
            </div>
        );
    }
    // Druhý faktor zapnutý, ale v této relaci ještě nepotvrzený: nic dalšího se neotevře
    if (mfa.needed) return <MfaChallenge factorId={mfa.factorId} email={account.email ?? ''} onDone={() => { setMfaVersion((v) => v + 1); setVersion((v) => v + 1); }} onLogout={logout} />;
    // Dvoufázové přihlášení je povinné: bez nastaveného druhého faktoru se pracovní prostor neotevře
    if (!mfa.enrolled) return <MfaRequired email={account.email ?? ''} onDone={() => { setMfaVersion((v) => v + 1); setVersion((v) => v + 1); }} onLogout={logout} />;
    if (state.error === 'setup') return <Box><p className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-slate-700">Kancelář ještě není v databázi zapnutá (chybí spuštění SQL lawyer.sql).</p></Box>;

    const access = state.access;
    if (isStaff && !hasLawyerAccess(access)) {
        // Člen týmu smí kancelář vyzkoušet bez zkušebního přístupu
        return <LawyerContext.Provider value={{ access: access ?? { user_id: account.id, email: account.email ?? '', status: 'active', until: null, firm_name: '', default_rate: 0 }, userId: account.id }}>{children}</LawyerContext.Provider>;
    }
    // První krok: dokud advokát nevyplní profil a údaje kanceláře, nic jiného se neotevře (platí i před koupí bez zkušební doby)
    if (access && !isStaff && !onboardingComplete(access) && (hasLawyerAccess(access) || access.status === 'requested')) return <Onboarding access={access} onChanged={() => setVersion((v) => v + 1)} />;
    if (access && hasLawyerAccess(access)) return <LawyerContext.Provider value={{ access, userId: account.id }}>{children}</LawyerContext.Provider>;
    // Bez platného přístupu (skončená zkušební doba nebo předplatné): kancelář se neotevře, jen nastavení a export dat ke čtení
    if (access && allowExpired) return <LawyerContext.Provider value={{ access, userId: account.id, locked: true }}>{children}</LawyerContext.Provider>;
    if (access) return <Paywall access={access} email={account.email ?? ''} onLogout={logout} />;

    // Nový uživatel: buď zkušební přístup na 14 dní, nebo rovnou koupě předplatného
    async function act(mode: 'trial' | 'buy') {
        setBusy(true); setError('');
        try {
            if (mode === 'trial' && code) {
                const r = await redeemFoundingCode(code);
                if ('error' in r) { setError(r.error); return; }
                forgetFoundingCode();
            } else if (mode === 'trial') {
                await startTrial(account!.id, account!.email ?? '');
                if (refCode) { await claimReferral(refCode); forgetReferralCode(); }
            }
            else await requestPaid(account!.id, account!.email ?? '');
            try { localStorage.removeItem(BUY_FLAG); } catch { /* nic */ }
            setVersion((v) => v + 1);
        } catch (err) { setError(err instanceof Error ? err.message : 'Nepodařilo se.'); } finally { setBusy(false); }
    }
    const wantsBuy = (() => { try { return typeof window !== 'undefined' && localStorage.getItem(BUY_FLAG) === '1'; } catch { return false; } })();
    const trialBtn = <button key="trial" type="button" onClick={() => void act('trial')} disabled={busy} className={wantsBuy ? ghostBtn : primaryBtn}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Clock size={16} />} {code ? 'Spustit 3 měsíce zdarma pro tým' : `Vyzkoušet ${refCode ? REFERRAL_TRIAL_DAYS : TRIAL_DAYS} dní zdarma`}</button>;
    const buyBtn = <button key="buy" type="button" onClick={() => void act('buy')} disabled={busy} className={wantsBuy ? primaryBtn : ghostBtn}><CreditCard size={16} /> Koupit předplatné hned</button>;

    return (
        <Box>
            <Briefcase size={30} className="mx-auto text-indigo-800" aria-hidden="true" />
            <h1 className="mt-3 text-3xl font-bold text-slate-900">Kancelář Pro</h1>
            {code
                ? <p className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm leading-relaxed text-emerald-950">Máte kód zakládající kanceláře <strong className="font-mono">{code}</strong>: kancelář pro až 5 advokátů (a 2 koncipienty) dostanete na 3 měsíce zdarma, bez karty. Kolegy pozvete v části Tým. Po třech měsících se nic samo neobnoví.</p>
                : refCode
                ? <p className="mt-2 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-sm leading-relaxed text-indigo-950">Kancelář Pro vám doporučil kolega: vyzkoušíte ji <strong>{REFERRAL_TRIAL_DAYS} dní zdarma</strong> místo {TRIAL_DAYS}, bez karty a bez závazku.</p>
                : <p className="mt-2 text-sm leading-relaxed text-slate-600">Vyzkoušejte kancelář {TRIAL_DAYS} dní zdarma, bez karty a bez závazku. Nebo si rovnou kupte předplatné, bez zkušební doby.</p>}
            <div className="mt-5 flex flex-wrap justify-center gap-3">{wantsBuy ? [buyBtn, trialBtn] : [trialBtn, buyBtn]}</div>
            <p className="mt-3 text-xs text-slate-500">Po skončení zkušební doby se kancelář otevře až po zaplacení předplatného. Data zůstávají uložená.</p>
            {error && <p role="alert" className="mt-3 text-sm text-rose-800">{error}</p>}
            {!code && (codeOpen
                ? <form onSubmit={(e) => { e.preventDefault(); const v = new FormData(e.currentTarget).get('kod'); if (typeof v === 'string' && v.trim()) { try { localStorage.setItem(FOUNDING_KEY, v.trim().toUpperCase()); } catch { /* jen v této stránce */ } setCode(v.trim().toUpperCase()); } }} className="mx-auto mt-4 flex max-w-xs gap-2"><input name="kod" aria-label="Kód" placeholder="ZAKLAD-…" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm uppercase" /><button type="submit" className={ghostBtn}>Použít</button></form>
                : <button type="button" onClick={() => setCodeOpen(true)} className="mt-4 text-xs font-semibold text-indigo-900 underline">Mám kód zakládající kanceláře</button>)}
            <p className="mt-5 text-xs"><Link href="/cenik" className="font-semibold text-indigo-900 underline">Ceník</Link> · <Link href="/" className="font-semibold text-indigo-900 underline">Co kancelář obsahuje</Link></p>
            <p className="mt-3 text-xs text-slate-500">Přihlášen jako {account.email}. <button type="button" onClick={logout} className="font-semibold underline">Odhlásit se</button></p>
        </Box>
    );
}

// Platební zeď: skončená zkušební doba, skončené předplatné nebo koupě bez zkušební doby
function Paywall({ access, email, onLogout }: { access: LawyerAccess; email: string; onLogout: () => void }) {
    const expired = access.status !== 'requested';
    return (
        <div className="mx-auto max-w-2xl px-4 py-14">
            <div className="text-center">
                <LogoSvg size={44} radius={11} />
                <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">{expired ? (access.status === 'trial' ? 'Zkušební doba skončila' : 'Předplatné skončilo') : 'Zaplaťte předplatné'}</h1>
                <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-600">{expired ? 'Kancelář se znovu otevře hned po zaplacení předplatného. Vaše spisy, klienti i lhůty zůstávají uložené a nic se neztratilo.' : 'Vyberte si tarif. Kancelář se otevře hned po zaplacení.'}</p>
            </div>
            <div className="mt-8 rounded-3xl border border-slate-200 bg-slate-50 p-5 sm:p-6"><BuyPlans canBuy={hasProfile(access)} /></div>
            <p className="mt-5 text-center text-xs leading-relaxed text-slate-500">Jste členem advokátní kanceláře? Předplatné za celý tým platí vedoucí kanceláře v části Tým.{expired && <> Svá data si můžete i bez předplatného prohlédnout a stáhnout v <Link href="/kancelar/export" className="font-semibold text-indigo-900 underline">Exportu dat</Link>, faktury najdete v <Link href="/kancelar/nastaveni#predplatne" className="font-semibold text-indigo-900 underline">Nastavení</Link>.</>}</p>
            <p className="mt-3 text-center text-xs text-slate-500">Přihlášen jako {email}. <button type="button" onClick={onLogout} className="font-semibold underline">Odhlásit se</button></p>
        </div>
    );
}
