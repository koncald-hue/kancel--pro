import type { SupabaseClient } from '@supabase/supabase-js';

// Hlavní vypínač AI: bez souhlasu uděleného v Nastavení (lawyer_access.ai_consent_at) server poskytovateli AI nic neodešle.
// Dotaz běží pod přihlášením uživatele, takže každý čte jen svůj souhlas.
export async function aiConsented(db: SupabaseClient, uid: string): Promise<boolean> {
    const { data, error } = await db.from('lawyer_access').select('ai_consent_at').eq('user_id', uid).maybeSingle();
    return !error && !!(data as { ai_consent_at?: string | null } | null)?.ai_consent_at;
}
