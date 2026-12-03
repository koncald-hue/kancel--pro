import { describe, expect, it } from 'vitest';
import { cvProblem, validateApplicant } from './applicants';

const base = { offerId: 12, name: 'Jana Nováková', email: 'jana@example.cz', message: 'Dobrý den, mám zájem o stáž ve vaší kanceláři.', consent: true };

describe('přihláška uchazeče', () => {
    it('přijme platnou přihlášku', () => { expect(validateApplicant(base).ok).toBe(true); });
    it('vyžaduje souhlas se zpracováním', () => { expect(validateApplicant({ ...base, consent: false })).toEqual({ ok: false, field: 'consent' }); });
    it('vyžaduje e-mail nebo telefon', () => { expect(validateApplicant({ ...base, email: '' })).toEqual({ ok: false, field: 'contact' }); expect(validateApplicant({ ...base, email: '', phone: '+420 777 111 222' }).ok).toBe(true); });
    it('odmítne špatný e-mail a krátkou zprávu', () => {
        expect(validateApplicant({ ...base, email: 'neni-mail' })).toEqual({ ok: false, field: 'contact' });
        expect(validateApplicant({ ...base, message: 'ahoj' })).toEqual({ ok: false, field: 'message' });
    });
    it('odmítne neplatné id nabídky', () => { expect(validateApplicant({ ...base, offerId: 'x' })).toEqual({ ok: false, field: 'offerId' }); });
});

describe('životopis', () => {
    it('povolí PDF do 4 MB, jiné odmítne', () => {
        expect(cvProblem('cv.pdf', 200_000)).toBeNull();
        expect(cvProblem('cv.exe', 1000)).not.toBeNull();
        expect(cvProblem('cv.pdf', 5 * 1024 * 1024)).not.toBeNull();
        expect(cvProblem('cv.pdf', 0)).not.toBeNull();
    });
});
