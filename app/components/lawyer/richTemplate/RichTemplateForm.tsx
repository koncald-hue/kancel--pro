'use client';

import { useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { ArrowLeft, Loader2, Trash2 } from 'lucide-react';
import { confirmAction } from '@/lib/confirm';
import { supabase } from '@/lib/supabase';
import { docToLegacyBody, parseRichDoc, type RichDoc } from '@/lib/richDoc';
import type { LawyerTemplate } from '@/lib/templates';
import { ghostBtn, inputCls, primaryBtn } from '../../situation/caseUi';

const RichTemplateEditor = dynamic(() => import('./RichTemplateEditor'), { ssr: false, loading: () => <p className="text-sm text-slate-500" role="status">Načítám editor…</p> });

// Vytvoření a úprava formátovaného vzoru: nový od nuly, z importovaného souboru nebo převedený starší textový vzor.
// Obsah se ukládá do sloupce content; sloupec body drží textové zrcadlo (pro seznam, hledání a doplněk do Wordu).
export default function RichTemplateForm({ template, seed, warnings, userId, onDone, onCancel }: { template: LawyerTemplate | null; seed: RichDoc; warnings: string[]; userId: string; onDone: () => Promise<void>; onCancel: () => void }) {
    const initial = useMemo(() => parseRichDoc(template?.content) ?? seed, [template, seed]);
    const rdRef = useRef<RichDoc>(initial);
    const [title, setTitle] = useState(template?.title ?? '');
    const [category, setCategory] = useState(template?.category ?? '');
    const [shared, setShared] = useState(template?.shared ?? false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    async function save(e: React.FormEvent) {
        e.preventDefault(); setBusy(true); setError('');
        const rd = rdRef.current;
        const row = { title: title.trim(), category: category.trim(), body: docToLegacyBody(rd), content: rd, shared, updated_at: new Date().toISOString() };
        const { error: err } = template ? await supabase.from('lawyer_templates').update(row).eq('id', template.id) : await supabase.from('lawyer_templates').insert({ ...row, user_id: userId });
        setBusy(false);
        if (err) { setError(/content|schema cache/i.test(err.message) ? 'Formátované vzory zatím nejsou v databázi zapnuté (chybí spuštění migrace 20261202_43_vzory-formatovany-obsah.sql).' : err.message); return; }
        await onDone();
    }
    async function remove() {
        if (!template || !await confirmAction('Opravdu smazat tento vzor?')) return;
        const { error: err } = await supabase.from('lawyer_templates').delete().eq('id', template.id);
        if (err) { setError(err.message); return; }
        await onDone();
    }

    return (
        <form onSubmit={save} className="space-y-4">
            <button type="button" onClick={onCancel} className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"><ArrowLeft size={15} /> Zpět do knihovny</button>
            {warnings.length > 0 && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"><p className="font-semibold">Soubor je načtený. Co je dobré vědět:</p><ul className="mt-1 list-disc pl-5">{warnings.map((w) => <li key={w}>{w}</li>)}</ul></div>}
            <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
                <label className="block text-xs font-semibold text-slate-600">Název vzoru *<input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={160} className={`${inputCls} mt-1 font-normal`} placeholder="např. Výzva k plnění" /></label>
                <label className="block text-xs font-semibold text-slate-600">Kategorie<input value={category} onChange={(e) => setCategory(e.target.value)} maxLength={60} className={`${inputCls} mt-1 font-normal`} placeholder="např. Dopisy" /></label>
            </div>
            <RichTemplateEditor initial={initial} onChange={(rd) => { rdRef.current = rd; }} />
            <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} className="mt-0.5 h-4 w-4 accent-indigo-800" /><span>Sdílet s kolegy z kanceláře (uvidí a mohou vyplňovat, upravovat můžete jen vy)</span></label>
            {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-900">{error}</p>}
            <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={busy || !title.trim()} className={primaryBtn}>{busy && <Loader2 size={15} className="animate-spin" />} Uložit vzor</button>
                <button type="button" onClick={onCancel} className={ghostBtn}>Zrušit</button>
                {template && <button type="button" onClick={() => void remove()} className={`${ghostBtn} ml-auto text-rose-800`}><Trash2 size={14} /> Smazat</button>}
            </div>
        </form>
    );
}
