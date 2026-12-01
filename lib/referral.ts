import { supabase } from './supabase';

// Doporuč kolegu: odkaz /kancelar?doporuceni=KP-XXXXXX. Kód se uloží v prohlížeči (přežije registraci i potvrzení e-mailu)
// a uplatní se při spuštění zkušebního přístupu: doporučená kancelář má 30 dní zdarma místo 14.
// Doporučitel dostane +1 měsíc zdarma, až doporučená kancelář poprvé zaplatí (hlídá databáze, viz 20261201_41_doporuc-kolegu.sql).
export const REFERRAL_KEY = 'kp-doporuceni';
export const REFERRAL_TRIAL_DAYS = 30;

const clean = (v: string) => v.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);

export function captureReferralCode(): string {
    try {
        const fromUrl = clean(new URLSearchParams(window.location.search).get('doporuceni') ?? '');
        if (fromUrl) localStorage.setItem(REFERRAL_KEY, fromUrl);
        return localStorage.getItem(REFERRAL_KEY) ?? '';
    } catch { return ''; }
}
export function forgetReferralCode() { try { localStorage.removeItem(REFERRAL_KEY); } catch { /* nic */ } }

/** Uplatní doporučení po založení zkušebního přístupu. Chyba (neplatný nebo vlastní kód) nevadí, zkušební doba zůstane 14 dní. */
export async function claimReferral(code: string): Promise<boolean> {
    const { error } = await supabase.rpc('claim_referral', { p_code: clean(code) });
    return !error;
}

export async function loadMyReferral(): Promise<{ code: string; referred: number; rewarded: number } | null> {
    const { data: code, error } = await supabase.rpc('my_referral_code');
    if (error || typeof code !== 'string') return null;
    const { data: rows } = await supabase.from('referrals').select('rewarded_at');
    const list = (rows ?? []) as { rewarded_at: string | null }[];
    return { code, referred: list.length, rewarded: list.filter((r) => r.rewarded_at).length };
}

export const referralUrl = (code: string) => `${(process.env.NEXT_PUBLIC_SITE_URL || 'https://kancelarpro.cz').replace(/\/$/, '')}/kancelar?doporuceni=${code}`;
