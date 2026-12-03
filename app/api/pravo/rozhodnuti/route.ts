import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { rateLimited } from '@/lib/serverSupabase';
import { mfaBlocked } from '@/lib/serverMfa';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Block = { texts?: { text?: string }[] };
const plain = (blocks: unknown): string => (Array.isArray(blocks) ? (blocks as Block[]).map((b) => (b.texts ?? []).map((t) => t.text ?? '').join('')).filter(Boolean).join('\n\n') : '');

// Plný text anonymizovaného rozhodnutí z Ministerstva spravedlnosti (rozhodnuti.justice.cz). Smí jen přihlášený uživatel; text se neukládá.
export async function GET(req: Request) {
    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    const client = createClient(supabaseUrl, supabaseAnonKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: userError } = await client.auth.getUser(token);
    if (userError || !userData.user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    if (mfaBlocked(userData.user, token)) return NextResponse.json({ error: 'mfa' }, { status: 401 });
    if (await rateLimited(`rozhodnuti:${userData.user.id}`, 40, 60_000)) return NextResponse.json({ error: 'rate' }, { status: 429 });

    const uuid = (new URL(req.url).searchParams.get('uuid') ?? '').trim();
    if (!UUID.test(uuid)) return NextResponse.json({ error: 'invalid' }, { status: 400 });
    try {
        const res = await fetch(`https://rozhodnuti.justice.cz/api/finaldoc/${uuid}`, { headers: { Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(15_000) });
        if (res.status === 404) return NextResponse.json({ error: 'notfound' }, { status: 404 });
        if (!res.ok) return NextResponse.json({ error: 'upstream' }, { status: 502 });
        const d = await res.json() as Record<string, unknown>;
        return NextResponse.json({ header: plain(d.header), verdict: plain(d.verdict), justification: plain(d.justification), information: plain(d.information) });
    } catch { return NextResponse.json({ error: 'upstream' }, { status: 502 }); }
}
