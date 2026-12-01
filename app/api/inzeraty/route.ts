import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { rateLimited, serviceClient } from '@/lib/serverSupabase';
import { mfaBlocked } from '@/lib/serverMfa';
import { cityOf } from '@/lib/directory';

// Inzeráty kanceláře na Studuj právo (nabídky práce a stáže) přímo z Kanceláře Pro. Prohlížeč mluví jen s Kanceláří; ta ověří advokáta
// (aktivní přístup, profil ověřený v registru ČAK) a se Studuj právo mluví server se sdíleným klíčem PARTNER_SECRET.
// Topování (99 Kč na 14 dní) se platí na stránce Studuj právo; Kancelář jen vrátí podepsaný odkaz.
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
    if (await rateLimited(`inz:${u.user.id}`, 60, 60_000)) return NextResponse.json({ error: 'rate' }, { status: 429 });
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
        const res = await fetch(`${studujpravo()}/api/partner/inzeraty${path}`, {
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
    const res = await partner(`?user=${me.userId}`);
    if (!res.ok) return res;
    const d = (await res.json()) as Record<string, unknown>;
    const a = me.access;
    const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    // Předvyplnění nového inzerátu z ověřeného profilu
    return NextResponse.json({ ...d, profile: { employer: s(a.firm_name) || s(a.display_name) || s(a.register_name), email: s(a.contact_email) || s(a.email), city: cityOf(s(a.office)) } }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
    const me = await lawyer(req);
    if (me instanceof NextResponse) return me;
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b || typeof b.action !== 'string' || !['save', 'withdraw', 'feature'].includes(b.action)) return NextResponse.json({ error: 'invalid' }, { status: 400 });
    // E-mail pro odpovědi uchazečů a odkaz na úpravy bere Kancelář z profilu, nejde ho podstrčit
    const a = me.access;
    const email = (typeof a.contact_email === 'string' && a.contact_email.trim()) || (typeof a.email === 'string' ? a.email.trim() : '');
    return partner('', { method: 'POST', body: JSON.stringify({ ...b, user: me.userId, employerEmail: email }) });
}
