import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { serviceClient } from '@/lib/serverSupabase';

const sameSecret = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

// Denně: smaže přihlášky uchazečů po uplynutí 6 měsíců (a jejich životopisy z úložiště). Plánovač volá s Authorization: Bearer <CRON_SECRET>.
export async function GET(req: Request) {
    const secret = process.env.CRON_SECRET;
    if (!secret || !sameSecret(req.headers.get('authorization') ?? '', `Bearer ${secret}`)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    const db = serviceClient();
    if (!db) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
    const { data, error } = await db.from('job_applicants').select('id, cv_path').lt('expires_at', new Date().toISOString()).limit(500);
    if (error) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
    const rows = data ?? [];
    const paths = rows.map((r) => r.cv_path as string | null).filter((p): p is string => !!p);
    if (paths.length) await db.storage.from('applicant-cvs').remove(paths);
    if (rows.length) await db.from('job_applicants').delete().in('id', rows.map((r) => r.id as string));
    return NextResponse.json({ deleted: rows.length });
}
