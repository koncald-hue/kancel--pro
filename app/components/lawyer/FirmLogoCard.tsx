'use client';

import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2, Lock, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { LOGO_EVENT, isLogoData, prepareLogo } from '@/lib/firmLogo';
import { ghostBtn, primaryBtn } from '../situation/caseUi';

// Logo kanceláře: zobrazí se v aplikaci nahoře u jména místo značky Kancelář Pro. Členové kanceláře mají logo společné,
// měnit ho smí vedoucí a správce; samostatný advokát si ho nastaví sám.
export default function FirmLogoCard({ canEdit }: { canEdit: boolean }) {
    const [logo, setLogo] = useState('');
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState('');
    const fileRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        let alive = true;
        void Promise.resolve(supabase.rpc('my_firm_logo')).then(({ data }) => { if (alive && isLogoData(data)) setLogo(data); });
        return () => { alive = false; };
    }, []);

    async function save(next: string) {
        setBusy(true); setMsg('');
        const { error } = await supabase.rpc('save_firm_logo', { p_logo: next });
        setBusy(false);
        if (error) { setMsg(/save_firm_logo|find the function/i.test(error.message) ? 'Logo zatím není v databázi zapnuté (chybí spuštění 20261201_42_logo-kancelare.sql).' : error.message); return; }
        setLogo(next);
        window.dispatchEvent(new Event(LOGO_EVENT));
        setMsg(next ? 'Logo je uložené a ukazuje se nahoře u jména.' : 'Logo je odstraněné, nahoře je zase značka Kancelář Pro.');
    }

    async function pick(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        setBusy(true); setMsg('');
        try { await save(await prepareLogo(file)); } catch (ex) { setMsg(ex instanceof Error ? ex.message : 'Logo se nepodařilo zpracovat.'); setBusy(false); }
    }

    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5" aria-label="Logo kanceláře">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><ImagePlus size={18} className="text-indigo-700" aria-hidden="true" /> Logo kanceláře</h2>
            <p className="mt-1 text-sm text-slate-600">Logo se ukazuje v aplikaci nahoře u jména místo značky Kancelář Pro. Nejlépe vodorovné nebo čtvercové, PNG s průhledným pozadím.</p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
                <span className="flex h-14 min-w-14 items-center justify-center rounded-xl border border-slate-200 bg-white px-2">
                    {logo
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={logo} alt="Logo kanceláře" className="max-h-12 max-w-40 object-contain" />
                        : <span className="text-xs text-slate-400">Žádné logo</span>}
                </span>
                {canEdit ? (
                    <>
                        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void pick(e)} className="sr-only" aria-label="Vybrat logo" />
                        <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className={primaryBtn}>{busy ? <Loader2 size={15} className="animate-spin" /> : <ImagePlus size={15} />} {logo ? 'Změnit logo' : 'Nahrát logo'}</button>
                        {logo && <button type="button" disabled={busy} onClick={() => void save('')} className={ghostBtn}><Trash2 size={15} /> Odstranit</button>}
                    </>
                ) : <p className="flex items-center gap-2 text-sm text-slate-600"><Lock size={15} className="text-slate-400" aria-hidden="true" /> Logo kanceláře mění vedoucí nebo správce.</p>}
            </div>
            {msg && <p role="status" className="mt-3 text-sm text-slate-700">{msg}</p>}
        </section>
    );
}
