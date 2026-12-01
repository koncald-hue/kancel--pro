import { supabase } from './supabase';

// Kód pro zakládající kanceláře (balíček pro 5 advokátů na 3 měsíce zdarma). Přijde v odkazu /kancelar?kod=…, uloží se v prohlížeči,
// aby přežil registraci a potvrzení e-mailu, a uplatní se při spuštění zkušebního přístupu.
export const FOUNDING_KEY = 'kp-zakladajici-kod';
export const FOUNDING_DAYS = 90;
export const FOUNDING_SEATS = 5;

const clean = (v: string) => v.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);

/** Vezme kód z adresy (?kod=) a zapamatuje ho; vrátí uložený kód nebo ''. */
export function captureFoundingCode(): string {
    try {
        const fromUrl = clean(new URLSearchParams(window.location.search).get('kod') ?? '');
        if (fromUrl) localStorage.setItem(FOUNDING_KEY, fromUrl);
        return localStorage.getItem(FOUNDING_KEY) ?? '';
    } catch { return ''; }
}
export function forgetFoundingCode() { try { localStorage.removeItem(FOUNDING_KEY); } catch { /* nic */ } }

const ERRORS: Record<string, string> = {
    code_invalid: 'Tento kód neexistuje. Zkontrolujte ho prosím, nebo nám napište.',
    code_used: 'Tento kód už uplatnil jiný účet.',
    already_paid: 'Máte už zaplacené předplatné, kód se proto neuplatnil.',
    member_of_other: 'Jste členem kanceláře, kterou vede někdo jiný. Kód musí uplatnit vedoucí kanceláře.',
};

/** Uplatní kód: založí kancelář (nebo použije tu, kterou uživatel vede) a odemkne jí balíček. Vrací datum konce, nebo chybu. */
export async function redeemFoundingCode(code: string): Promise<{ until: string } | { error: string }> {
    const { data, error } = await supabase.rpc('redeem_founding_code', { p_code: clean(code) });
    if (error) { const key = Object.keys(ERRORS).find((k) => error.message.includes(k)); return { error: key ? ERRORS[key] : 'Kód se nepodařilo uplatnit.' }; }
    return { until: String(data) };
}

/** Náhodný čitelný kód, např. ZAKLAD-7KQ4M2 (bez snadno zaměnitelných znaků). */
export function newFoundingCode(): string {
    const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    return 'ZAKLAD-' + Array.from(bytes, (b) => abc[b % abc.length]).join('');
}
