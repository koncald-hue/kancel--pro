'use client';

import { useEffect, useState } from 'react';
import { supabase } from './supabase';

// Dvoufázové přihlášení (TOTP) přes Supabase Auth. Úroveň aal1 = jen heslo, aal2 = heslo + kód z aplikace.
export type TotpFactor = { id: string; friendly_name?: string | null; status: string };

export async function listTotp(): Promise<TotpFactor[]> {
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error) throw new Error(error.message);
    return (data.totp ?? []) as TotpFactor[]; // jen ověřené faktory
}

export async function enrollTotp(name: string): Promise<{ id: string; qr: string; secret: string }> {
    // Nedokončené předchozí pokusy se uklidí, jinak by Supabase hlásil duplicitní název
    const all = await supabase.auth.getUser();
    for (const f of (all.data.user?.factors ?? []) as TotpFactor[]) if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `${name} ${new Date().toISOString().slice(0, 16)}` });
    if (error) throw new Error(error.message);
    return { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

export async function verifyCode(factorId: string, code: string): Promise<void> {
    const ch = await supabase.auth.mfa.challenge({ factorId });
    if (ch.error) throw new Error(ch.error.message);
    const v = await supabase.auth.mfa.verify({ factorId, challengeId: ch.data.id, code: code.replace(/\s/g, '') });
    if (v.error) throw new Error(/invalid/i.test(v.error.message) ? 'Kód nesouhlasí. Zkontrolujte čas v telefonu a zkuste další kód.' : v.error.message);
}

export async function removeTotp(factorId: string): Promise<void> {
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    if (error) throw new Error(error.message);
}

export type MfaState = { loading: boolean; needed: boolean; factorId: string; enrolled: boolean };
// Po přihlášení heslem: má účet zapnutý druhý faktor (enrolled) a je ho v této relaci ještě potřeba potvrdit (needed)?
// Když se stav nepodaří zjistit, nikoho kvůli tomu nezamykáme (enrolled: true).
export function useMfaState(userId: string | undefined, version = 0): MfaState {
    const [s, setS] = useState<{ key: string; needed: boolean; factorId: string; enrolled: boolean }>({ key: '', needed: false, factorId: '', enrolled: false });
    const key = userId ? `${userId}:${version}` : '';
    useEffect(() => {
        if (!userId) return;
        let alive = true;
        (async () => {
            try {
                const lvl = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
                if (lvl.error || !lvl.data) throw new Error('mfa');
                const enrolled = lvl.data.nextLevel === 'aal2';
                const needed = enrolled && lvl.data.currentLevel !== 'aal2';
                const f = needed ? await listTotp() : [];
                if (alive) setS({ key, needed: needed && f.length > 0, factorId: f[0]?.id ?? '', enrolled });
            } catch { if (alive) setS({ key, needed: false, factorId: '', enrolled: true }); }
        })();
        return () => { alive = false; };
    }, [userId, key]);
    const ready = !!userId && s.key === key;
    return { loading: !!userId && !ready, needed: ready && s.needed, factorId: ready ? s.factorId : '', enrolled: ready && s.enrolled };
}
