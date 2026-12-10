'use client';

import { Sparkles } from 'lucide-react';
import { useAiConsent } from '@/lib/aiConsent';

// Označení u každé funkce s AI: že ji dělá umělá inteligence, zda je zapnutá, a vypínač přímo na místě
export default function AiSwitch({ what, compact = false }: { what: string; compact?: boolean }) {
    const { on, busy, error, set } = useAiConsent();
    if (on === null) return null;
    return (
        <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border text-xs ${on ? 'border-violet-200 bg-violet-50 text-violet-950' : 'border-slate-200 bg-slate-50 text-slate-700'} ${compact ? 'px-2.5 py-1.5' : 'px-3 py-2'}`} role="note">
            <Sparkles size={13} className="shrink-0 text-violet-700" aria-hidden="true" />
            <span className="min-w-0 flex-1"><strong>{what} dělá umělá inteligence (OpenAI).</strong> {on ? 'AI je zapnutá: odejde jen to, co potvrdíte, a osobní údaje se předtím zakryjí.' : 'AI je vypnutá, nic se neodešle.'}</span>
            <button type="button" onClick={() => void set(!on)} disabled={busy} className="shrink-0 cursor-pointer rounded-md border border-current/20 bg-white px-2 py-0.5 font-semibold hover:bg-slate-50">{on ? 'Vypnout AI' : 'Zapnout AI'}</button>
            {error && <span role="alert" className="w-full text-rose-800">{error}</span>}
        </div>
    );
}
