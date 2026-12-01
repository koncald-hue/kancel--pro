import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { rateLimited, serviceClient } from '@/lib/serverSupabase';
import { mfaBlocked } from '@/lib/serverMfa';

// Praktikanti ze Studuj právo přímo v Kanceláři: poptávka, předvybraní kandidáti a „Mám zájem“.
// Prohlížeč mluví jen s Kanceláří; ta ověří advokáta (aktivní přístup, profil ověřený v registru ČAK) a se Studuj právo
// mluví server se sdíleným klíčem PARTNER_SECRET. Údaje kanceláře (název, ev. č. ČAK, adresa, kontakt) se berou z profilu,
// advokát je nepíše znovu.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder';
const studujpravo = () => (process.env.STUDUJPRAVO_URL || 'https://studujpravo.cz').replace(/\/$/, '');

type Me = { userId: string; access: Record<string, unknown> };

async function lawyer(req: Request): Promise<Me | NextResponse> {
    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    const user = createClient(supabaseUrl, supabaseAnonKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: u, error } = await user.auth.getUser(token);
    if (error || !u.user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    if (mfaBlocked(u.user, token)) return NextResponse.json({ error: 'mfa' }, { status: 401 });
    if (await rateLimited(`prak:${u.user.id}`, 60, 60_000)) return NextResponse.json({ error: 'rate' }, { status: 429 });
    const { data: allowed } = await user.rpc('has_lawyer_access');
    if (allowed !== true) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
    const db = serviceClient();
    if (!db) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
    const { data: access } = await db.from('lawyer_access').select('verification_status, firm_name, display_name, register_name, bar_number, office, ico, website, contact_email, email, phone').eq('user_id', u.user.id).maybeSingle();
    if (!access || access.verification_status !== 'verified') return NextResponse.json({ error: 'profile' }, { status: 403 });
    return { userId: u.user.id, access };
}

async function partner(path: string, init?: RequestInit): Promise<NextResponse> {
    const secret = process.env.PARTNER_SECRET;
    if (!secret) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
    try {
        const res = await fetch(`${studujpravo()}/api/partner/staze${path}`, {
            ...init, headers: { 'Content-Type': 'application/json', 'x-partner-secret': secret }, cache: 'no-store', signal: AbortSignal.timeout(15_000),
        });
        const d = await res.json().catch(() => ({ error: 'unavailable' }));
        return NextResponse.json(d, { status: res.status, headers: { 'Cache-Control': 'no-store' } });
    } catch {
        return NextResponse.json({ error: 'unavailable' }, { status: 503 });
    }
}

export async function GET(req: Request) {
    const me = await lawyer(req);
    if (me instanceof NextResponse) return me;
    return partner(`?user=${me.userId}`);
}

export async function POST(req: Request) {
    const me = await lawyer(req);
    if (me instanceof NextResponse) return me;
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b) return NextResponse.json({ error: 'invalid' }, { status: 400 });
    const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    if (b.action === 'save') {
        const a = me.access;
        return partner('', { method: 'POST', body: JSON.stringify({
            action: 'save', user: me.userId,
            // Údaje kanceláře vždy z ověřeného profilu (nejdou podstrčit z prohlížeče)
            firmName: s(a.firm_name) || s(a.display_name) || s(a.register_name), contactName: s(a.display_name) || s(a.register_name),
            email: s(a.contact_email) || s(a.email), phone: s(a.phone), barNumber: s(a.bar_number), ico: s(a.ico),
            address: s(a.office), website: s(a.website),
            cities: b.cities, years: b.years, areas: b.areas, positions: b.positions, pay: b.pay, hours: b.hours, note: b.note,
            paid: b.paid === true, terms: b.terms === true,
        }) });
    }
    if (b.action === 'interest') return partner('', { method: 'POST', body: JSON.stringify({ action: 'interest', user: me.userId, student: b.student, message: b.message }) });
    if (b.action === 'close') return partner('', { method: 'POST', body: JSON.stringify({ action: 'close', user: me.userId }) });
    return NextResponse.json({ error: 'invalid' }, { status: 400 });
}
