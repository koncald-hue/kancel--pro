import { NextResponse } from 'next/server';
import OpenAI from 'openai';
import { createClient } from '@supabase/supabase-js';
import { rateLimited } from '@/lib/serverSupabase';
import { mfaBlocked } from '@/lib/serverMfa';
import { AI_MAX_CHARS } from '@/lib/redact';
import { loadShield, shieldReport } from '@/lib/serverAiShield';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder';
let client: OpenAI | null = null;
export const maxDuration = 60;

const SYSTEM = {
    summary: 'Jsi asistent českého advokáta. Stručně a věcně shrň poskytnutý text v češtině: o co jde, kdo co požaduje, jaké jsou uvedené lhůty a data, co zbývá udělat. Nic nedomýšlej. Pokud něco v textu chybí nebo je nejasné, napiš to. Údaje v hranatých závorkách (např. [Osoba 1], [E-mail 2]) jsou zakryté osobní údaje: ponech je přesně v tomto tvaru a nedoplňuj je.',
    reply: 'Jsi asistent českého advokáta. Na základě poskytnutého textu navrhni stručný, zdvořilý koncept odpovědi v češtině jako PODKLAD pro advokáta. Nevymýšlej fakta, čísla paragrafů ani judikaturu, které v textu nejsou. Kde potřebuješ údaj, který neznáš, napiš [DOPLNIT]. Údaje v hranatých závorkách (např. [Osoba 1]) jsou zakryté osobní údaje: ponech je přesně v tomto tvaru.',
    route: 'Jsi asistent českého advokáta. Dostaneš e-mail a očíslovaný seznam otevřených spisů. Rozhodni, ke kterému spisu e-mail patří. Odpověz POUZE JSON ve tvaru {"vec": číslo spisu, "duvod": "jedna krátká věta česky"}. Když si nejsi jistý nebo žádný spis nesedí, dej "vec": 0. Nic si nevymýšlej.',
    brief: 'Jsi asistent českého advokáta. Z podkladů spisu připrav v češtině stručný přehled před jednáním: 1) o co ve spisu jde, 2) dosavadní průběh v bodech s daty, 3) otevřené lhůty a úkoly, 4) co zjevně chybí nebo je nejasné. Vycházej VÝHRADNĚ z podkladů, nic nedomýšlej, nepřidávej paragrafy ani judikaturu, které v podkladech nejsou.',
    client: 'Jsi asistent českého advokáta. Z podkladů spisu napiš klientovi srozumitelné shrnutí v češtině, bez právnického žargonu: co se ve spisu stalo, v jaké je fázi a co bude dál. Maximálně 12 vět, vykej. Nic nedomýšlej, neslibuj výsledek. Kde podklady neříkají, co bude dál, napiš, že to advokát upřesní.',
    draft: 'Jsi asistent českého advokáta. Podle ÚKOLU, pokynů advokáta a podkladů spisu připrav v češtině KONCEPT dokumentu jako podklad pro advokáta, ne hotový text. Použij obvyklou strukturu daného druhu dokumentu (označení soudu nebo adresáta, účastníci, spis, odůvodnění, návrh nebo požadavek, datum a podpis). Údaje, které v podkladech nejsou (adresy, rodná čísla, částky, data), NEVYMÝŠLEJ a označ je jako [DOPLNIT: co]. Nevymýšlej paragrafy ani judikaturu; kde by byl vhodný odkaz na předpis, napiš [OVĚŘIT: ustanovení].',
    ask: 'Jsi asistent českého advokáta. Odpověz česky a stručně na OTÁZKU pouze podle poskytnutých podkladů spisu a dokumentů. U každého tvrzení uveď, z kterého dokumentu nebo záznamu vychází (např. „podle dokumentu smlouva.pdf“). Pokud odpověď v podkladech není, řekni to přímo a nic nedomýšlej.',
    check: 'Jsi pečlivý kontrolor podání v české advokátní kanceláři. Dostaneš KONCEPT PODÁNÍ a ÚDAJE ZE SPISU. Najdi konkrétní problémy: 1) nesoulad účastníků, částek, dat nebo spisové značky mezi podáním a spisem, 2) chybějící obvyklé náležitosti (označení soudu či úřadu, účastníků, věci, čeho se podatel domáhá, datum, podpis), 3) přílohy zmíněné v textu, které nejsou mezi přílohami, 4) vnitřní rozpory a překlepy v číslech. Odpověz česky jako seznam: nejdřív „Chyby“, pak „Upozornění“, u každého bodu krátká citace z podání v uvozovkách. Nehodnoť právní strategii a nic nevymýšlej. Když nic nenajdeš, napiš to jednou větou.',
    meeting: 'Jsi asistent českého advokáta. Dostaneš poznámky nebo diktát z jednání s klientem (může obsahovat chyby z přepisu řeči). Odpověz POUZE JSON {"nadpis": "krátký název jednání", "zapis": "věcný zápis v bodech, česky", "ukoly": [{"nazev": "konkrétní úkol pro kancelář", "termin": "RRRR-MM-DD nebo null"}]}. Termín uveď jen tehdy, když z poznámek jasně plyne; dnešní datum je uvedeno na začátku. Nic nedomýšlej.',
    compare: 'Jsi asistent českého advokáta. Dostaneš dvě verze téhož dokumentu (VERZE A je starší, VERZE B novější). Česky a stručně: 1) vypiš věcné změny (co bylo, co je nově), seřazené od nejdůležitější, 2) u každé změny uveď, komu prospívá a jaké riziko přináší klientovi advokáta, 3) upozorni na nově doplněné nebo vypuštěné sankce, lhůty, odpovědnost a částky. Formální a stylistické úpravy jen souhrnně jednou větou. Nic nedomýšlej.',
    lhuty: 'Jsi asistent českého advokáta. Dostaneš text soudní nebo úřední písemnosti. Najdi všechny lhůty, které z ní plynou pro adresáta (odvolání, odpor, vyjádření, doplnění, zaplacení apod.). Odpověz POUZE JSON {"lhuty": [{"nazev": "krátký název úkonu", "pocet": číslo nebo null, "jednotka": "den" | "tyden" | "mesic" | "rok" | null, "datum": "RRRR-MM-DD" nebo null, "od": "doruceni" | "pravni_moc" | "vyhlaseni" | "zverejneni" | "neuveden", "citat": "DOSLOVNĚ zkopírovaná věta z textu, ze které lhůta plyne"}]}. Citát musí být v textu přesně. Nic nevymýšlej; když text žádnou lhůtu neobsahuje, vrať prázdný seznam.',
    epr: 'Jsi asistent české advokátní kanceláře. Z podkladů (smlouva, faktury, upomínky) vytáhni údaje pro návrh na elektronický platební rozkaz. Odpověz POUZE JSON {"pohledavky": [{"dluznik": "jméno nebo název", "adresa": "adresa dlužníka", "ico_rc": "IČO nebo rodné číslo", "jistina": číslo v Kč, "splatnost": "RRRR-MM-DD", "faktura": "číslo faktury nebo smlouvy", "poznamka": "z čeho pohledávka vznikla, 1 věta"}]}. Každá neuhrazená faktura je samostatná položka. Údaj, který v podkladech není, nech prázdný (""); nic nedomýšlej ani nepočítej úroky.',
} as const;
// Značky ze štítu musí projít odpovědí beze změny, jinak by je nešlo vrátit zpět
const TAGS = ' Údaje v hranatých závorkách (např. [Osoba 1], [Adresa 2], [E-mail 1]) jsou zakryté osobní údaje: ponech je přesně v tomto tvaru, nic za ně nedosazuj a nevymýšlej.';
const JSON_MODES = new Set(['route', 'meeting', 'lhuty', 'epr']);

// Asistent nad textem, který advokát výslovně vybral. Posílá se jen tento text, po zakrytí identifikátorů provedeném i tady na serveru.
// Funguje jen s udělenými souhlasem (lawyer_access.ai_consent_at) a text se na serveru neukládá ani nelogují.
export async function POST(req: Request) {
    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    const user = createClient(supabaseUrl, supabaseAnonKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: u, error } = await user.auth.getUser(token);
    if (error || !u.user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    if (mfaBlocked(u.user, token)) return NextResponse.json({ error: 'mfa' }, { status: 401 });
    if (await rateLimited(`caseai:${u.user.id}`, 12, 60_000)) return NextResponse.json({ error: 'rate' }, { status: 429 });
    const { data: allowed } = await user.rpc('has_lawyer_access');
    if (allowed !== true) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
    const consent = await user.from('lawyer_access').select('ai_consent_at').eq('user_id', u.user.id).maybeSingle();
    if (consent.error || !consent.data?.ai_consent_at) return NextResponse.json({ error: 'consent' }, { status: 403 });
    if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: 'disabled' }, { status: 503 });

    const body = await req.json().catch(() => null) as { mode?: unknown; text?: unknown; confirmed?: unknown } | null;
    // Každé odeslání potvrzuje advokát výslovně (klient tohle pole nastaví jen po zaškrtnutí)
    if (body?.confirmed !== true) return NextResponse.json({ error: 'not_confirmed' }, { status: 400 });
    const MODES = ['summary', 'reply', 'route', 'brief', 'client', 'draft', 'ask', 'check', 'meeting', 'compare', 'lhuty', 'epr'] as const;
    const mode = MODES.find((m) => m === body.mode) ?? null;
    const raw = typeof body.text === 'string' ? body.text : '';
    if (!mode || raw.trim().length < 20) return NextResponse.json({ error: 'invalid', message: 'Zadejte aspoň krátký text.' }, { status: 400 });
    if (raw.length > AI_MAX_CHARS) return NextResponse.json({ error: 'too_long', message: `Text je delší než ${AI_MAX_CHARS} znaků.` }, { status: 400 });
    // Štít: před odesláním se zakryjí osobní údaje (známí klienti a účastníci, jména, identifikátory); odpověď se vrátí zpět
    const shield = await loadShield(user);
    const text = shield.hide(raw);
    try {
        client ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
        const exact = mode === 'route' || mode === 'lhuty' || mode === 'epr' || mode === 'check';
        const res = await client.chat.completions.create({
            model: mode === 'lhuty' || mode === 'check' || mode === 'compare' || mode === 'epr' ? 'gpt-4o' : 'gpt-4o-mini',
            temperature: exact ? 0 : 0.2,
            max_tokens: mode === 'route' ? 150 : mode === 'draft' || mode === 'compare' || mode === 'epr' ? 1800 : 1000,
            ...(JSON_MODES.has(mode) && mode !== 'route' ? { response_format: { type: 'json_object' as const } } : {}),
            messages: [{ role: 'system', content: SYSTEM[mode] + TAGS }, { role: 'user', content: text }],
        }, { signal: AbortSignal.timeout(55_000) });
        return NextResponse.json({ answer: shield.restore((res.choices[0]?.message?.content ?? '').trim()), redacted: shield.total(), shield: shieldReport(shield, text) }, { headers: { 'Cache-Control': 'no-store' } });
    } catch { return NextResponse.json({ error: 'upstream' }, { status: 502 }); }
}
