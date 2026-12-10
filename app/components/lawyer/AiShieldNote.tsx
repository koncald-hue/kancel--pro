'use client';

import { EyeOff } from 'lucide-react';
import type { ShieldInfo } from '@/lib/aiClient';

const LABEL: Record<string, [string, string]> = { 'Osoba': ['jméno', 'jmen'], 'Adresa': ['adresa', 'adres'], 'Rodné číslo': ['rodné číslo', 'rodných čísel'], 'Účet': ['účet', 'účtů'], 'IBAN': ['IBAN', 'IBAN'], 'E-mail': ['e-mail', 'e-mailů'], 'Telefon': ['telefon', 'telefonů'], 'Doklad': ['doklad', 'dokladů'], 'IČO': ['IČO', 'IČO'], 'DIČ': ['DIČ', 'DIČ'], 'Datum narození': ['datum narození', 'dat narození'] };
const part = (k: string, n: number) => { const [one, many] = LABEL[k] ?? [k.toLowerCase(), k.toLowerCase()]; return n === 1 ? `1 ${one}` : `${n} ${many}`; };

// Výsledek štítu u odpovědi AI: co se před odesláním zakrylo a přesně jaký text odešel
export default function AiShieldNote({ shield }: { shield: ShieldInfo | null }) {
    if (!shield) return null;
    const parts = Object.entries(shield.counts).filter(([, n]) => n > 0).map(([k, n]) => part(k, n));
    return (
        <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-950" role="note">
            <p className="flex items-start gap-1.5"><EyeOff size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{parts.length ? <>Před odesláním do AI Kancelář zakryla osobní údaje ({parts.join(', ')}) a nahradila je značkami. Odpověď vidíte se skutečnými údaji.</> : <>Kancelář text před odesláním zkontrolovala a osobní údaje v něm nenašla.</>}</span></p>
            {shield.sent && <details className="mt-1"><summary className="cursor-pointer font-semibold">Ukázat, co přesně odešlo do AI</summary><pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap rounded bg-white p-2 text-[11px] leading-relaxed text-slate-800">{shield.sent}</pre></details>}
        </div>
    );
}
