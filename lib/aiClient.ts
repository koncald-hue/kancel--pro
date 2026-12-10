import { supabase } from './supabase';

// Volání asistenta (AI) z prohlížeče. Server před odesláním poskytovateli zakryje osobní údaje a odpověď vrátí zpět;
// v `shield` vrací, co zakryl, a přesný text, který odešel.
export type ShieldInfo = { counts: Record<string, number>; total: number; sent?: string };
export type AiMode = 'summary' | 'reply' | 'route' | 'brief' | 'client' | 'draft' | 'ask' | 'check' | 'meeting' | 'compare' | 'lhuty' | 'epr';
export type AiResult = { ok: true; answer: string; shield: ShieldInfo | null } | { ok: false; error: string };

export const aiErrorText = (code?: string, message?: string) =>
    code === 'disabled' ? 'AI není na serveru zapnutá.'
        : code === 'consent' ? 'AI je vypnutá. Zapněte ji vypínačem u této funkce nebo v Nastavení.'
            : code === 'rate' ? 'Příliš mnoho dotazů, zkuste to za chvíli.'
                : code === 'too_long' ? (message || 'Text je pro AI příliš dlouhý.')
                    : message || 'AI teď neodpověděla. Zkuste to znovu.';

export async function askAi(mode: AiMode, text: string): Promise<AiResult> {
    try {
        const { data: { session } } = await supabase.auth.getSession();
        const res = await fetch('/api/case-ai', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` }, body: JSON.stringify({ mode, text, confirmed: true }) });
        const out = await res.json().catch(() => ({})) as { answer?: string; shield?: ShieldInfo; error?: string; message?: string };
        if (!res.ok) return { ok: false, error: aiErrorText(out.error, out.message) };
        return { ok: true, answer: out.answer ?? '', shield: out.shield ?? null };
    } catch { return { ok: false, error: 'Spojení selhalo.' }; }
}
