'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CreditCard, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { startComgatePayment } from '@/lib/payStart';
import { czk } from '@/lib/lawyer';
import { PLANS, savingPct, type PlanId, type Prices } from '@/lib/plans';
import { RECURRING_ENABLED } from '@/lib/paymentFlags';

// Výběr tarifu a zaplacení přes Comgate. Koupit lze jen s vyplněným profilem (kontroluje i databáze).
export default function BuyPlans({ canBuy = true }: { canBuy?: boolean }) {
    const [prices, setPrices] = useState<Prices | null>(null);
    const [loaded, setLoaded] = useState(false);
    const [autoRenew, setAutoRenew] = useState(true);
    const [agree, setAgree] = useState(false);
    const [busy, setBusy] = useState<PlanId | null>(null);
    const [msg, setMsg] = useState('');

    useEffect(() => {
        let cancelled = false;
        void Promise.resolve(supabase.rpc('lawyer_prices')).then(({ data, error }) => { if (cancelled) return; if (!error && data) setPrices(data as Prices); setLoaded(true); });
        return () => { cancelled = true; };
    }, []);

    async function buy(plan: PlanId) {
        if (!agree) { setMsg('Nejdřív prosím potvrďte souhlas s obchodními podmínkami.'); return; }
        setBusy(plan); setMsg('');
        try {
            const { data, error } = await supabase.rpc('create_lawyer_order', { p_plan: plan });
            if (error) { setMsg(error.message); return; }
            const pay = await startComgatePayment(String(data), RECURRING_ENABLED && autoRenew);
            if (pay.redirected) return;
            setMsg(pay.error ?? 'Platební brána je dočasně nedostupná. Zkuste to prosím za chvíli znovu.');
        } finally { setBusy(null); }
    }

    if (!loaded) return <p className="text-sm text-slate-500" role="status">Načítám ceny…</p>;
    const offered = PLANS.filter((pl) => (prices?.[pl.id] ?? 0) > 0);
    if (!prices || offered.length === 0) return <p className="text-sm text-slate-600">Ceny budou brzy zveřejněny.</p>;

    return (
        <div className="text-left">
            <div className="grid gap-3 sm:grid-cols-3">
                {offered.map((pl) => {
                    const pct = savingPct(prices, pl.id);
                    return (
                        <button key={pl.id} type="button" onClick={() => void buy(pl.id)} disabled={!canBuy || !!busy}
                            className="flex cursor-pointer flex-col items-start rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs transition hover:border-indigo-400 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60">
                            <span className="text-sm font-semibold text-slate-600">{pl.name}</span>
                            <span className="mt-1 text-xl font-bold text-slate-900">{czk(prices[pl.id])}</span>
                            <span className="text-xs text-slate-500">{pl.unit}{pct > 0 ? ` · ušetříte ${pct} %` : ''}</span>
                            <span className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-bold text-white">{busy === pl.id ? <Loader2 size={13} className="animate-spin" /> : <CreditCard size={13} />} Zaplatit</span>
                        </button>
                    );
                })}
            </div>
            {RECURRING_ENABLED && <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm text-slate-800"><input type="checkbox" checked={autoRenew} onChange={(e) => setAutoRenew(e.target.checked)} className="mt-1" /><span>Automaticky obnovovat. Platba kartou se po každém období sama zopakuje ve stejné výši, dokud obnovování nezrušíte v Nastavení (kdykoli, bez udání důvodu).</span></label>}
            <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm text-slate-800"><input type="checkbox" checked={agree} onChange={(e) => { setAgree(e.target.checked); setMsg(''); }} className="mt-1" /><span>Souhlasím s <Link href="/obchodni-podminky" target="_blank" className="font-semibold text-indigo-900 underline">obchodními podmínkami</Link> a beru na vědomí <Link href="/ochrana-osobnich-udaju" target="_blank" className="font-semibold text-indigo-900 underline">zásady ochrany osobních údajů</Link>. Předplatné začne platit dnem zaplacení.</span></label>
            {!canBuy && <p className="mt-3 rounded-lg bg-indigo-50 p-3 text-sm text-indigo-950">Předplatné si můžete koupit až po vyplnění profilu.</p>}
            {msg && <p role="alert" className="mt-3 text-sm text-rose-800">{msg}</p>}
            <p className="mt-4 text-xs leading-relaxed text-slate-500">Platíte kartou (Visa, Mastercard), přes Google Pay, Apple Pay nebo bankovním převodem. Platby zajišťuje Comgate, a.s. Fakturu vám pošleme e-mailem. <Link href="/doprava-a-platba" target="_blank" className="underline">Doprava a platba</Link></p>
        </div>
    );
}
