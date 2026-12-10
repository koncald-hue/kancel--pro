import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const level = vi.fn();
vi.mock('./supabase', () => ({ supabase: { auth: { mfa: { getAuthenticatorAssuranceLevel: () => level(), listFactors: async () => ({ data: { totp: [{ id: 'f1', status: 'verified' }] }, error: null }) } } } }));

import { useMfaState } from './mfa';

async function state(result: unknown) {
    level.mockResolvedValueOnce(result);
    const { result: hook } = renderHook(() => useMfaState('u1'));
    await waitFor(() => expect(hook.current.loading).toBe(false));
    return hook.current;
}

describe('povinné dvoufázové přihlášení', () => {
    it('účet bez druhého faktoru není zabezpečený a musí si ho nastavit', async () => {
        expect(await state({ data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null })).toMatchObject({ enrolled: false, needed: false });
    });
    it('účet s faktorem po zadání hesla musí potvrdit kód', async () => {
        expect(await state({ data: { currentLevel: 'aal1', nextLevel: 'aal2' }, error: null })).toMatchObject({ enrolled: true, needed: true, factorId: 'f1' });
    });
    it('po potvrzení kódem je vše v pořádku', async () => {
        expect(await state({ data: { currentLevel: 'aal2', nextLevel: 'aal2' }, error: null })).toMatchObject({ enrolled: true, needed: false });
    });
    it('když se stav nepodaří zjistit, nikoho nezamkne', async () => {
        expect(await state({ data: null, error: { message: 'network' } })).toMatchObject({ enrolled: true, needed: false });
    });
});
