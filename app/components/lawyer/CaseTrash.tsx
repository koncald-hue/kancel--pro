'use client';

import { useCallback, useEffect, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { confirmAction } from '@/lib/confirm';
import { deleteCase, loadTrashedCases, restoreCase, type TrashedCase } from '@/lib/cases';
import { loadBundle, removeCaseStorage } from '@/lib/caseFile';

// Koš pod seznamem spisů: smazaný spis jde obnovit, natrvalo se maže jen odsud. Prázdný koš se nezobrazuje.
export default function CaseTrash() {
    const [items, setItems] = useState<TrashedCase[]>([]);
    const [busy, setBusy] = useState('');
    const [error, setError] = useState('');

    const reload = useCallback(() => loadTrashedCases().then(setItems), []);
    useEffect(() => { reload().catch(() => { /* bez koše se seznam spisů zobrazí dál */ }); }, [reload]);

    async function restore(c: TrashedCase) {
        setBusy(c.id); setError('');
        try {
            await restoreCase(c.id);
            // Obnovený spis se má hned objevit v seznamu nahoře
            window.location.reload();
        } catch (e) { setError((e as Error).message); setBusy(''); }
    }

    async function purge(c: TrashedCase) {
        if (!await confirmAction(`Opravdu natrvalo smazat spis „${c.title}“ včetně souborů? Nelze vrátit zpět.`, { title: 'Smazat natrvalo?', confirmLabel: 'Smazat natrvalo', typeToConfirm: 'SMAZAT' })) return;
        setBusy(c.id); setError('');
        try {
            // Soubory v úložišti smí mazat jen přístup k živému spisu, proto se spis nejdřív vyjme z koše
            await restoreCase(c.id);
            const { files } = await loadBundle(c.id);
            await removeCaseStorage(files);
            await deleteCase(c.id);
            await reload();
        } catch (e) { setError((e as Error).message); await reload().catch(() => {}); }
        setBusy('');
    }

    if (!items.length) return null;
    return (
        <details className="mt-8 rounded-2xl border border-slate-200 bg-white p-4">
            <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-800"><Trash2 size={15} aria-hidden="true" /> Koš ({items.length})</summary>
            {error && <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2 text-sm text-rose-900">{error}</p>}
            <ul className="mt-3 divide-y divide-slate-100">
                {items.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900">{c.title}</p>
                            <p className="text-xs text-slate-500">{c.client_name ? `${c.client_name} · ` : ''}smazáno {new Date(c.deleted_at).toLocaleDateString('cs-CZ')}</p>
                        </div>
                        <div className="flex gap-3">
                            <button type="button" disabled={Boolean(busy)} onClick={() => void restore(c)} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-800 hover:border-indigo-700 disabled:opacity-50"><RotateCcw size={14} aria-hidden="true" /> Obnovit</button>
                            <button type="button" disabled={Boolean(busy)} onClick={() => void purge(c)} className="cursor-pointer text-sm text-rose-700 hover:underline disabled:opacity-50">Smazat natrvalo</button>
                        </div>
                    </li>
                ))}
            </ul>
        </details>
    );
}
