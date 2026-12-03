import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { serviceClient } from '@/lib/serverSupabase';
import { cvProblem, validateApplicant } from '@/lib/applicants';
import { safeFileName } from '@/lib/caseFile';
import { mailConfigured, sendMail } from '@/lib/mail';
import { getSiteOrigin } from '@/lib/siteUrl';

// Přihláška uchazeče z inzerátu zadaného přes Kancelář Pro. Posílá ji server Studuj právo (hlavička x-partner-secret = PARTNER_SECRET),
// z prohlížeče sem přihláška přijít nemůže. Uloží se do Kanceláře (ne do e-mailu) a zadavatel inzerátu dostane jen upozornění bez údajů uchazeče.
const digest = (s: string) => createHash('sha256').update(s).digest();
function authorized(req: Request): boolean {
    const secret = process.env.PARTNER_SECRET ?? '';
    return secret.length >= 32 && timingSafeEqual(digest(secret), digest(req.headers.get('x-partner-secret') ?? ''));
}

export async function POST(req: Request) {
    if (!authorized(req)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
    const form = await req.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: 'invalid' }, { status: 400 });
    const fields = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string')) as Record<string, string>;
    const v = validateApplicant(fields);
    if (!v.ok) return NextResponse.json({ error: 'validation', field: v.field }, { status: 400 });
    const owner = (fields.owner ?? '').trim();
    if (!/^[0-9a-f-]{36}$/i.test(owner)) return NextResponse.json({ error: 'invalid' }, { status: 400 });
    const cv = form.get('cv');
    const file = cv instanceof File && cv.size > 0 ? cv : null;
    if (file) { const p = cvProblem(file.name, file.size); if (p) return NextResponse.json({ error: 'cv', message: p }, { status: 400 }); }

    const db = serviceClient();
    if (!db) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
    const { data: lawyer } = await db.from('lawyer_access').select('user_id, status, until, verification_status, contact_email, email').eq('user_id', owner).maybeSingle();
    const today = new Date().toISOString().slice(0, 10);
    const active = lawyer && lawyer.verification_status === 'verified' && (lawyer.status === 'active' || lawyer.status === 'trial') && (!lawyer.until || String(lawyer.until) >= today);
    if (!active) return NextResponse.json({ error: 'notfound' }, { status: 404 });

    // Tentýž člověk tutéž nabídku jednou za den stačí (dvojklik)
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const { data: dup } = await db.from('job_applicants').select('id').eq('user_id', owner).eq('offer_id', v.value.offerId).eq('name', v.value.name).eq('email', v.value.email).gte('created_at', since).limit(1);
    if (dup?.length) return NextResponse.json({ ok: true, duplicate: true });

    const id = crypto.randomUUID();
    let cvPath: string | null = null;
    if (file) {
        cvPath = `${owner}/${id}/${safeFileName(file.name)}`;
        const up = await db.storage.from('applicant-cvs').upload(cvPath, Buffer.from(await file.arrayBuffer()), { contentType: file.type || undefined });
        if (up.error) return NextResponse.json({ error: 'failed' }, { status: 500 });
    }
    const { error } = await db.from('job_applicants').insert({
        id, user_id: owner, offer_id: v.value.offerId, offer_title: v.value.offerTitle, name: v.value.name, email: v.value.email, phone: v.value.phone, message: v.value.message,
        cv_path: cvPath, cv_name: file?.name ?? '', cv_size: file?.size ?? 0,
    });
    if (error) { if (cvPath) await db.storage.from('applicant-cvs').remove([cvPath]); return NextResponse.json({ error: 'failed' }, { status: 500 }); }

    const to = String(lawyer.contact_email || lawyer.email || '');
    if (to && mailConfigured()) {
        await sendMail(to, 'Nový uchazeč o nabídku ze Studuj právo', [
            'Dobrý den,', '', `na vaši nabídku${v.value.offerTitle ? ` „${v.value.offerTitle}“` : ''} se přihlásil nový uchazeč.`, '',
            'Z důvodu ochrany osobních údajů ho najdete jen v Kanceláři Pro, ne v tomto e-mailu:', `${getSiteOrigin() ?? ''}/kancelar/uchazeci`, '', 'Kancelář Pro',
        ].join('\n')).catch((e) => console.warn('[uchazec] mail', (e as Error).message));
    }
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
