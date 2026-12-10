import type { SupabaseClient } from '@supabase/supabase-js';
import { createShield, type Entity, type Shield } from './anonymizer';

// Štít před AI na serveru: poslední místo, kudy text odchází k poskytovateli AI. Bez ohledu na to, co poslal prohlížeč,
// se tu zakryjí jména klientů, účastníků a kontaktů, které kancelář vede, jejich adresy, IČO a data narození,
// k tomu vše, co vypadá jako jméno, a identifikátory s pevným tvarem (rodná čísla, účty, e-maily, telefony).
// Dotazy běží pod přihlášením uživatele, takže štít zná jen údaje jeho kanceláře. Tabulka nahrazení se nikam neukládá.
type Row = { name?: string | null; address?: string | null; ico?: string | null; birth?: string | null; client_name?: string | null };

const birthForms = (b: string): string[] => {
    const m = b.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return [b];
    const [, y, mo, d] = m;
    return [`${Number(d)}. ${Number(mo)}. ${y}`, `${Number(d)}.${Number(mo)}.${y}`, `${d}.${mo}.${y}`, `${d}. ${mo}. ${y}`];
};

export function shieldFromRows(rows: Row[]): Shield {
    const people: string[] = [];
    const values: Entity[] = [];
    for (const r of rows) {
        for (const n of [r.name, r.client_name]) if (n && n.trim().length > 2) people.push(n.trim());
        if (r.address && r.address.trim().length >= 6) values.push({ kind: 'Adresa', value: r.address.trim() });
        if (r.ico && /^\d{8}$/.test(r.ico.trim())) values.push({ kind: 'IČO', value: r.ico.trim() });
        if (r.birth) for (const f of birthForms(r.birth.trim())) values.push({ kind: 'Datum narození', value: f });
    }
    return createShield({ people, values, autoNames: true });
}

export async function loadShield(db: SupabaseClient): Promise<Shield> {
    const [clients, contacts, cases] = await Promise.all([
        db.from('lawyer_clients').select('name, address, ico, birth').limit(5000),
        db.from('case_contacts').select('name, ico, birth').limit(8000),
        db.from('cases').select('client_name').limit(5000),
    ]);
    // Když některý dotaz selže, štít jede dál s tím, co má (odhad jmen a pevné identifikátory platí vždy)
    const rows = [clients, contacts, cases].flatMap((r) => (r.error ? [] : (r.data ?? []) as Row[]));
    return shieldFromRows(rows);
}

// Souhrn pro odpověď: co se před odesláním zakrylo a jak přesně vypadal odeslaný text
export const shieldReport = (s: Shield, sent?: string) => ({ counts: s.counts, total: s.total(), ...(sent !== undefined ? { sent } : {}) });
