'use client';

import { useCallback, useEffect, useState } from 'react';
import { Copy } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { FOUNDING_DAYS, FOUNDING_SEATS, newFoundingCode } from '@/lib/foundingCode';
import { ghostBtn, inputCls, primaryBtn } from '../situation/caseUi';

type Code = { code: string; label: string; days: number; used_by: string | null; used_at: string | null; created_at: string };
const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://kancelarpro.cz';
const linkFor = (code: string) => `${SITE.replace(/\/$/, '')}/kancelar?kod=${code}`;

// Správa: osobní kódy „zakládající kancelář“ (3 měsíce zdarma, jednorázové). Kód = jedna kancelář, takže je vidět, kdo ho uplatnil.
export default function AdminFoundingCodes({ emailOf }: { emailOf: (userId: string) => string }) {
    const [codes, setCodes] = useState<Code[]>([]);
    const [label, setLabel] = useState('');
    const [msg, setMsg] = useState('');
    const load = useCallback(async () => {
        const { data, error } = await supabase.from('founding_codes').select('*').order('created_at', { ascending: false });
        if (error) { setMsg(/founding_codes/.test(error.message) ? 'Chybí spuštění SQL 20261201_40_kody-zakladajici-kancelare.sql.' : error.message); return; }
        setCodes((data ?? []) as Code[]);
    }, []);
    useEffect(() => { const id = setTimeout(() => void load(), 0); return () => clearTimeout(id); }, [load]);

    async function create() {
        if (!label.trim()) return;
        const code = newFoundingCode();
        const { error } = await supabase.from('founding_codes').insert({ code, label: label.trim().slice(0, 200), days: FOUNDING_DAYS, seats: FOUNDING_SEATS });
        if (error) { setMsg(error.message); return; }
        setLabel(''); setMsg(`Kód vytvořen, odkaz: ${linkFor(code)}`); void load();
    }
    const copy = (code: string) => { void navigator.clipboard?.writeText(linkFor(code)); setMsg('Odkaz zkopírován.'); };

    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-bold text-slate-900">Zakládající kanceláře: tým na 3 měsíce zdarma</h2>
            <p className="mt-1 text-sm text-slate-600">Každý kód platí pro jednu kancelář. Kancelář se zaregistruje přes odkaz a dostane na {FOUNDING_DAYS} dní balíček pro {FOUNDING_SEATS} advokátů a 2 koncipienty (bez karty, nic se samo neobnoví) a profil v katalogu advokátů na Studuj právo.</p>
            <div className="mt-3 flex flex-wrap items-end gap-2">
                <label className="min-w-64 flex-1 text-xs font-semibold text-slate-600">Pro koho (kancelář, kraj)
                    <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="např. AK Novák, Plzeňský kraj" className={`${inputCls} mt-1 block w-full`} />
                </label>
                <button type="button" onClick={() => void create()} disabled={!label.trim()} className={primaryBtn}>Vytvořit kód</button>
            </div>
            {msg && <p className="mt-2 break-all text-xs text-slate-700" role="status">{msg}</p>}
            {codes.length > 0 && (
                <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead className="text-xs uppercase text-slate-500"><tr><th className="py-1.5 pr-3">Kód</th><th className="py-1.5 pr-3">Pro koho</th><th className="py-1.5 pr-3">Stav</th><th /></tr></thead>
                        <tbody>{codes.map((c) => (
                            <tr key={c.code} className="border-t border-slate-100">
                                <td className="py-2 pr-3 font-mono text-xs">{c.code}</td>
                                <td className="py-2 pr-3">{c.label}</td>
                                <td className="py-2 pr-3 text-xs">{c.used_by ? <span className="font-semibold text-emerald-800">uplatněno {c.used_at ? new Date(c.used_at).toLocaleDateString('cs-CZ') : ''}{emailOf(c.used_by) ? ` · ${emailOf(c.used_by)}` : ''}</span> : <span className="text-slate-500">čeká</span>}</td>
                                <td className="py-2 text-right">{!c.used_by && <button type="button" onClick={() => copy(c.code)} className={ghostBtn}><Copy size={14} /> Odkaz</button>}</td>
                            </tr>
                        ))}</tbody>
                    </table>
                </div>
            )}
        </section>
    );
}
