// Uchazeči o práci a stáž z inzerátů přes Kancelář Pro: ověření přihlášky, stavy a texty.
export type ApplicantStatus = 'new' | 'invited' | 'rejected' | 'hired';
export const APPLICANT_STATUS: Record<ApplicantStatus, string> = { new: 'Nový', invited: 'Pozvaný', rejected: 'Odmítnutý', hired: 'Přijatý' };
export type Applicant = {
    id: string; user_id: string; offer_id: number; offer_title: string; name: string; email: string; phone: string; message: string;
    cv_path: string | null; cv_name: string; cv_size: number; status: ApplicantStatus; note: string; consent_at: string; created_at: string; decided_at: string | null; expires_at: string;
};

export const CV_MAX_BYTES = 4 * 1024 * 1024;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export type ApplicantInput = { offerId: number; offerTitle: string; name: string; email: string; phone: string; message: string };
export type ApplicantCheck = { ok: true; value: ApplicantInput } | { ok: false; field: 'offerId' | 'name' | 'contact' | 'message' | 'consent' };

// Souhlas se zpracováním je povinný, uchazeč musí uvést e-mail nebo telefon
export function validateApplicant(b: Record<string, unknown>): ApplicantCheck {
    const offerId = Number(b.offerId);
    if (!Number.isInteger(offerId) || offerId <= 0) return { ok: false, field: 'offerId' };
    const name = clean(b.name, 120);
    if (name.length < 2) return { ok: false, field: 'name' };
    const email = clean(b.email, 160);
    const phone = clean(b.phone, 40);
    if ((!email && !phone) || (email && !EMAIL.test(email)) || (phone && !/^[+\d][\d\s()-]{5,}$/.test(phone))) return { ok: false, field: 'contact' };
    const message = typeof b.message === 'string' ? b.message.replace(/\r/g, '').trim().slice(0, 4000) : '';
    if (message.length < 10) return { ok: false, field: 'message' };
    if (b.consent !== true && b.consent !== 'true' && b.consent !== 'on') return { ok: false, field: 'consent' };
    return { ok: true, value: { offerId, offerTitle: clean(b.offerTitle, 200), name, email, phone, message } };
}

// CV: PDF, Word, ODT nebo RTF, do 4 MB (stejně jako přílohy formuláře na Studuj právo)
const CV_EXT = /\.(pdf|docx?|odt|rtf)$/i;
export function cvProblem(name: string, size: number): string | null {
    if (!CV_EXT.test(name)) return 'Životopis nahrajte jako PDF, Word, ODT nebo RTF.';
    if (size <= 0) return 'Soubor je prázdný.';
    if (size > CV_MAX_BYTES) return 'Životopis může mít nejvýše 4 MB.';
    return null;
}
