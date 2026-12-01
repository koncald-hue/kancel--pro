'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Gift } from 'lucide-react';
import { loadMyReferral, referralUrl, REFERRAL_TRIAL_DAYS } from '@/lib/referral';
import { ghostBtn } from '../situation/caseUi';

// Nastavení: osobní odkaz „Doporučte kolegovi“. Kolega dostane 30 dní zkoušení, vy +1 měsíc za každou kancelář, která si předplatné koupí.
export default function ReferralCard() {
    const [data, setData] = useState<{ code: string; referred: number; rewarded: number } | null>(null);
    const [copied, setCopied] = useState(false);
    useEffect(() => { let alive = true; void loadMyReferral().then((d) => { if (alive) setData(d); }); return () => { alive = false; }; }, []);
    if (!data) return null;
    const url = referralUrl(data.code);
    const copy = () => { void navigator.clipboard?.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); };

    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5" aria-label="Doporučte kolegovi">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Gift size={18} className="text-indigo-800" aria-hidden="true" /> Doporučte Kancelář Pro kolegovi</h2>
            <p className="mt-1 text-sm text-slate-600">Kolega, který se zaregistruje přes váš odkaz, si Kancelář vyzkouší {REFERRAL_TRIAL_DAYS} dní zdarma místo 14. Vy dostanete <strong>1 měsíc předplatného zdarma</strong> za každou doporučenou kancelář, která si předplatné koupí.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800">{url}</code>
                <button type="button" onClick={copy} className={ghostBtn}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Zkopírováno' : 'Kopírovat odkaz'}</button>
            </div>
            <p className="mt-2 text-xs text-slate-500">Doporučeno: {data.referred} · Odměněno: {data.rewarded} {data.rewarded === 1 ? 'měsícem' : 'měsíci'} zdarma</p>
        </section>
    );
}
