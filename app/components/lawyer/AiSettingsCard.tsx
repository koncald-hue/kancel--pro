'use client';

import { Sparkles } from 'lucide-react';
import { useAiConsent } from '@/lib/aiConsent';
import { ghostBtn, primaryBtn } from '../situation/caseUi';

// Hlavní vypínač AI pro celý účet. Vypnuto = Kancelář neodešle poskytovateli AI nic, kontroluje to i server.
export default function AiSettingsCard() {
    const { on, busy, error, set } = useAiConsent();
    return (
        <section id="ai" className="rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="ai-title">
            <h3 id="ai-title" className="flex items-center gap-2 text-lg font-bold text-slate-900"><Sparkles size={18} className="text-violet-700" aria-hidden="true" /> Asistent (AI)</h3>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">Jeden vypínač pro všechny funkce s umělou inteligencí. Stejný vypínač najdete i přímo u každé z nich. {on === null ? '' : on ? <strong className="text-emerald-800">Je zapnutý.</strong> : <strong className="text-slate-800">Je vypnutý, Kancelář neodešle poskytovateli AI nic.</strong>}</p>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate-700">
                <li>AI jen navrhuje text. Nic nemaže, nic neposílá klientům a nezapisuje do výkazů ani faktur.</li>
                <li>Každé místo, kde AI pracuje, je označené a odesílá se jen to, co sami potvrdíte.</li>
                <li><strong>Před každým odesláním Kancelář text projde a osobní údaje zakryje:</strong> jména klientů, účastníků a kontaktů, které vedete (i v jiných pádech), jména rozpoznaná v textu, adresy, data narození, IČO, rodná čísla, účty, e-maily a telefony. Nahradí je značkami jako [Osoba 1] a odpověď vám vrátí se skutečnými údaji. Tabulka nahrazení se nikam neukládá.</li>
                <li>U každé odpovědi je vidět, co se zakrylo, a jde zobrazit přesně ten text, který odešel.</li>
                <li>Používá se v Asistentovi ve spisu (přehled, koncepty, kontrola podání, zápis z jednání, porovnání verzí), ve Strategii obrany, v Rešerši, u druhého názoru na lhůty z datové zprávy, při vytažení pohledávek pro platební rozkaz, u návrhu spisu k e-mailu a v nápovědě při hledání.</li>
                <li>Poskytovatel je OpenAI, data zpracuje pravděpodobně mimo EU, proto je AI ve výchozím stavu vypnutá. Rozpoznávání jmen není neomylné (neobvyklé jméno nebo popis osoby), u důvěrných věcí zvažte, co odesíláte.</li>
            </ul>
            {on !== null && <button type="button" onClick={() => void set(!on)} disabled={busy} className={`${on ? ghostBtn : primaryBtn} mt-4`}>{on ? 'Vypnout asistenta (AI)' : 'Zapnout asistenta (AI)'}</button>}
            {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-2.5 text-sm text-rose-900">{error}</p>}
        </section>
    );
}
