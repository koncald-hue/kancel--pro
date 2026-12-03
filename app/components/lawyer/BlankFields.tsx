'use client';

import { useMemo, useState } from 'react';
import { labelBefore, suggestInText } from '@/lib/richDoc';
import { inputCls, primaryBtn } from '../situation/caseUi';

// Místa k doplnění v prostém textu (e-mail, hromadný e-mail): podtržítka, tečky nebo [závorky] se nabídnou jako formulář.
// Hodnota se zadá do políčka a tlačítkem se dosadí na místo; advokát nic nepíše do závorek ručně.
export default function BlankFields({ text, onChange }: { text: string; onChange: (next: string) => void }) {
    const blanks = useMemo(() => suggestInText(text).filter((s) => s.kind !== 'slozene').map((s) => ({ ...s, label: s.label || labelBefore(text, s.start) || 'Doplnit' })), [text]);
    const [vals, setVals] = useState<Record<string, string>>({});
    if (!blanks.length) return null;
    const put = (i: number) => {
        const b = blanks[i]; const v = (vals[`${b.start}`] ?? '').trim(); if (!v) return;
        onChange(text.slice(0, b.start) + v + text.slice(b.end));
        setVals((x) => { const n = { ...x }; delete n[`${b.start}`]; return n; });
    };
    return (
        <section className="mt-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs" aria-label="Místa k doplnění">
            <p className="font-bold uppercase tracking-wide text-sky-900">Místa k doplnění ({blanks.length})</p>
            <ul className="mt-2 space-y-1.5">
                {blanks.slice(0, 12).map((b, i) => (
                    <li key={b.start} className="flex flex-wrap items-center gap-1.5">
                        <label className="flex min-w-0 flex-1 items-center gap-2 font-semibold text-slate-700"><span className="w-36 shrink-0 truncate">{b.label}</span>
                            <input value={vals[`${b.start}`] ?? ''} onChange={(e) => setVals({ ...vals, [`${b.start}`]: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); put(i); } }} className={`${inputCls} !py-1 font-normal`} aria-label={`Doplnit: ${b.label}`} />
                        </label>
                        <button type="button" onClick={() => put(i)} disabled={!(vals[`${b.start}`] ?? '').trim()} className={`${primaryBtn} !px-3 !py-1 text-xs`}>Vložit do textu</button>
                    </li>
                ))}
            </ul>
            {blanks.length > 12 && <p className="mt-1 text-slate-500">Dalších {blanks.length - 12} míst doplníte po vložení prvních.</p>}
        </section>
    );
}
