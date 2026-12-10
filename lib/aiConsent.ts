'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { confirmAction } from './confirm';

// Hlavní vypínač AI (lawyer_access.ai_consent_at) pro všechna místa s AI. Změna na jednom místě se hned projeví všude.
const EVENT = 'kancelar-ai-souhlas';
export const AI_TURN_ON_TEXT = 'Zapnout asistenta (AI)? Text, který k AI výslovně pošlete, zpracuje OpenAI, pravděpodobně mimo EU. Osobní údaje (jména klientů a účastníků, adresy, rodná čísla, účty, e-maily, telefony) Kancelář předtím zakryje a v odpovědi je vrátí zpět. Vypnout ho můžete kdykoli.';

export function useAiConsent() {
    const [on, setOn] = useState<boolean | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => {
        let alive = true;
        const load = async () => {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) { if (alive) setOn(false); return; }
            const { data, error: e } = await supabase.from('lawyer_access').select('ai_consent_at').eq('user_id', session.user.id).maybeSingle();
            if (alive) setOn(!e && !!(data as { ai_consent_at?: string | null } | null)?.ai_consent_at);
        };
        void load();
        const onChange = (ev: Event) => { if (alive) setOn((ev as CustomEvent<boolean>).detail); };
        window.addEventListener(EVENT, onChange);
        return () => { alive = false; window.removeEventListener(EVENT, onChange); };
    }, []);
    const set = useCallback(async (next: boolean, opts: { confirmed?: boolean } = {}) => {
        if (next && !opts.confirmed && !await confirmAction(AI_TURN_ON_TEXT)) return;
        setBusy(true); setError('');
        const { error: e } = await supabase.rpc('set_ai_consent', { p_on: next });
        if (e) setError(e.message);
        else { setOn(next); window.dispatchEvent(new CustomEvent(EVENT, { detail: next })); }
        setBusy(false);
    }, []);
    return { on, busy, error, set };
}
