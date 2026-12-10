import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { aiConsented } from './serverAi';

const db = (row: unknown, error: unknown = null) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error }) }) }) }) }) as unknown as SupabaseClient;

describe('hlavní vypínač AI', () => {
    it('se zapnutým asistentem AI smí', async () => { expect(await aiConsented(db({ ai_consent_at: '2026-12-10T10:00:00Z' }), 'u')).toBe(true); });
    it('bez souhlasu AI nesmí', async () => { expect(await aiConsented(db({ ai_consent_at: null }), 'u')).toBe(false); });
    it('bez účtu kanceláře AI nesmí', async () => { expect(await aiConsented(db(null), 'u')).toBe(false); });
    it('při chybě databáze AI nesmí', async () => { expect(await aiConsented(db(null, { message: 'x' }), 'u')).toBe(false); });
});
