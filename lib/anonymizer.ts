// Anonymizér: nahradí osobní údaje v textu číslovanými značkami ([Osoba 1], [Rodné číslo 1] …) a umí je vrátit zpět.
// Celé se děje v prohlížeči, text ani tabulka nahrazení nikam neodchází a neukládají se. Stejná hodnota dostane vždy stejnou značku,
// takže AI i čtenář rozliší, kdo je kdo. Jména nejsou poznatelná jistě: nabízí se kandidáti a advokát je potvrdí.

export type Kind = 'Osoba' | 'Rodné číslo' | 'Účet' | 'IBAN' | 'E-mail' | 'Telefon' | 'Doklad' | 'IČO' | 'DIČ' | 'Datum narození' | 'Adresa';
export type Entity = { kind: Kind; value: string };
export type Anonymized = { text: string; map: Record<string, string>; counts: Partial<Record<Kind, number>> };

const validRc = (m: string) => { const d = m.replace(/\D/g, ''); if (d.length < 9) return false; const mm = Number(d.slice(2, 4)) % 50 % 20; const dd = Number(d.slice(4, 6)); return mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31; };
const validAccount = (m: string) => { const [left, bank] = m.split('/').map((x) => x.replace(/\s/g, '')); return left.replace(/\D/g, '').length >= 6 && !/^(19|20)\d{2}$/.test(bank ?? ''); };

// Pořadí je důležité: delší a přesnější tvary dřív, aby je nerozbilo něco obecnějšího
const RULES: [Kind, RegExp, ((m: string) => boolean)?][] = [
    ['IBAN', /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,4})?\b/g],
    ['Rodné číslo', /\b\d{6}\s?\/\s?\d{3,4}\b/g, validRc],
    ['Účet', /\b(?:\d{1,6}-)?\d{2,10}\s?\/\s?\d{4}\b(?![.,]\d)/g, validAccount],
    ['E-mail', /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/gu],
    ['Datum narození', /\b(?:nar\.|narozen[aáý]?)\s*(?:dne\s*)?\d{1,2}\.\s*\d{1,2}\.\s*\d{4}/gi],
    ['Doklad', /\b(?:OP|pas|cestovní doklad|číslo dokladu)\s*(?:č\.?|číslo)?\s*[A-Z]{0,2}\s?\d{6,9}\b/gi],
    ['IČO', /\bIČO?\s*:?\s*\d{8}\b/gi],
    ['DIČ', /\bDIČ\s*:?\s*[A-Z]{2}\d{8,10}\b/gi],
    ['Telefon', /(?:\+|00)\s?\d{3}[\s.-]?\d{3}[\s.-]?\d{3}[\s.-]?\d{3}\b/g],
    ['Telefon', /(?<![\d/])\d{3}[\s.-]\d{3}[\s.-]\d{3}(?![\d/])/g],
    // Adresa: ulice s číslem popisným, PSČ a obec („Dlouhá 12, 110 00 Praha 1“)
    ['Adresa', /\b\p{Lu}[\p{L}.\- ]{2,40}\s\d{1,4}(?:\/\d{1,4})?[a-z]?,\s*\d{3}\s?\d{2}\s+\p{Lu}[\p{L}\-]{1,30}(?:\s\p{Lu}[\p{L}\-]{2,30})?(?:\s\d{1,2}\b)?/gu],
];

const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TITLES = /^(?:JUDr|Mgr|Ing|Bc|MUDr|Ph\.?D|CSc|DiS|MBA|Dr|prof|doc)\.?$/i;
// Jména se skloňují: hledá se kmen slova (bez posledního písmene u delších slov) a libovolná koncovka
const stem = (t: string) => t.slice(0, t.length > 4 ? t.length - 1 : t.length);

// Slova, která začínají velkým písmenem, ale jméno osoby nejsou
const STOP = new Set(['Úřad', 'Policie', 'Ministerstvo', 'Exekutorský', 'Exekutorského', 'Finanční', 'Katastrální', 'Obecní', 'Správní', 'Insolvenční', 'Okresního', 'Krajského', 'Nejvyššího', 'Ústavního', 'Městského', 'Obchodní', 'Rejstřík', 'Sbírky', 'Evropské', 'Evropská', 'Unie', 'Praha', 'Brno', 'Ostrava', 'Plzeň', 'Olomouc', 'Liberec', 'Zlín', 'Smlouva', 'Žaloba', 'Soud', 'Okresní', 'Krajský', 'Nejvyšší', 'Městský', 'Vrchní', 'Ústavní', 'Česká', 'České', 'Republika', 'Republiky', 'Občanský', 'Zákoník', 'Zákon', 'Trestní', 'Dne', 'Čl', 'Kč', 'Sb', 'Žalobce', 'Žalovaný', 'Žalovaná', 'Navrhovatel', 'Odpůrce', 'Poškozený', 'Obviněný', 'Pan', 'Paní', 'Klient', 'Klientka', 'Svědek', 'Svědkyně', 'Advokát', 'Advokátka', 'Soudce', 'Soudkyně', 'Volal', 'Volala', 'Firma', 'Společnost', 'Banka']);
const NAME_RE = /(?<![\p{L}])(?:\p{Lu}\p{Ll}{2,})(?:\s+(?:\p{Lu}\p{Ll}{2,})){1,2}(?![\p{L}])/gu;

// Kandidáti na jména osob: dvě až tři slova s velkým písmenem za sebou, bez místních a obecných názvů. Je to jen nabídka k potvrzení.
export function suggestNames(text: string): string[] {
    const seen = new Set<string>();
    for (const m of text.matchAll(NAME_RE)) {
        const words = m[0].split(/\s+/);
        if (words.some((w) => STOP.has(w) || TITLES.test(w))) continue;
        seen.add(words.join(' '));
    }
    return [...seen].slice(0, 40);
}

// Firemní tvary a tituly nejsou jméno osoby; firmy se zakrývají jen celým názvem, ne po jednotlivých slovech
const LEGAL_FORM = /(?:^|\s)(?:s\.\s?r\.\s?o\.|a\.\s?s\.|spol\.|v\.\s?o\.\s?s\.|k\.\s?s\.|z\.\s?s\.|o\.\s?p\.\s?s\.|z\.\s?ú\.|SE|družstvo|nadace|spolek)(?:\s|$|,)/i;
// Oslovení a tituly před jménem: „panu Novákovi“, „JUDr. Svobodová“ – následující slovo (či dvě) je jméno
const HONORIFIC = /(?<![\p{L}])(?:[Pp]an|[Pp]ana|[Pp]anu|[Pp]anem|[Pp]aní|[Ss]lečn\p{L}*|p\.|JUDr\.|Mgr\.|Ing\.|Bc\.|MUDr\.|Dr\.|[Kk]lient\p{L}*|[Ss]věd\p{L}*)\s+(\p{Lu}\p{Ll}{2,}(?:\s+\p{Lu}\p{Ll}{2,})?)(?![\p{L}])/gu;
const fold = (t: string) => t.toLowerCase();
const tokensOf = (full: string) => full.split(/\s+/).filter((t) => /^\p{L}[\p{L}.-]{2,}$/u.test(t) && !TITLES.test(t) && !(t.includes('.') && t === t.toLowerCase()));

export type ShieldOptions = {
    people?: string[]; // jména osob a firem, která systém zná (klienti, účastníci, protistrany)
    values?: Entity[]; // další známé údaje: adresy, IČO, data narození…
    autoNames?: boolean; // navíc zakrýt vše, co vypadá jako jméno (dvě slova s velkým písmenem, jméno po oslovení či titulu)
};
export type Shield = {
    hide: (text: string) => string;
    restore: (text: string) => string;
    restoreDeep: <T>(value: T) => T;
    map: Record<string, string>;
    counts: Partial<Record<Kind, number>>;
    total: () => number;
};

// Štít před AI: jedna instance na jedno odeslání. Všechny texty skryté stejným štítem sdílejí značky, takže stejný člověk je
// všude [Osoba 1] a odpověď AI jde vrátit zpět. Tabulka nahrazení žije jen v paměti po dobu požadavku a nikam se neukládá.
export function createShield(opt: ShieldOptions = {}): Shield {
    const map: Record<string, string> = {}; // značka -> původní hodnota
    const byValue = new Map<string, string>(); // druh|hodnota -> značka
    const counters: Partial<Record<Kind, number>> = {};
    const tag = (kind: Kind, value: string) => {
        const k = `${kind}|${value.toLowerCase().replace(/\s+/g, ' ')}`;
        const known = byValue.get(k);
        if (known) return known;
        counters[kind] = (counters[kind] ?? 0) + 1;
        const t = `[${kind} ${counters[kind]}]`;
        byValue.set(k, t); map[t] = value;
        return t;
    };
    const known = [...new Set((opt.people ?? []).map((p) => p.trim().replace(/\s+/g, ' ')).filter((p) => p.length > 2))];
    const values = (opt.values ?? []).filter((v) => v.value.trim().length >= 4);

    const hidePerson = (text: string, full: string) => {
        const tokens = tokensOf(full);
        if (!tokens.length) return text;
        const label = () => tag('Osoba', full);
        const parts = full.split(/\s+/).filter((t) => !TITLES.test(t)).map((t) => (tokens.includes(t) ? `${esc(stem(t))}\\p{L}*` : esc(t)));
        const whole = new RegExp(`(?<![\\p{L}])${parts.join('[\\s,]+')}(?![\\p{L}])`, 'giu');
        let out = text.replace(whole, label);
        // Dvouslovné jméno i v obráceném pořadí („Nová Petra“ i „Petra Nová“)
        if (parts.length === 2) out = out.replace(new RegExp(`(?<![\\p{L}])${parts[1]}[\\s,]+${parts[0]}(?![\\p{L}])`, 'giu'), label);
        // Samotné příjmení a jméno jen u osob (ne firem) a jen s velkým písmenem, aby se nezakrývala běžná slova
        if (LEGAL_FORM.test(` ${full} `) || tokens.length > 3) return out;
        for (const t of [...tokens].reverse()) { if (t.length < 4 || STOP.has(t)) continue; out = out.replace(new RegExp(`(?<![\\p{L}])${esc(stem(t))}\\p{L}*`, 'gu'), label); }
        return out;
    };

    const hide = (input: string): string => {
        if (!input) return input;
        // Značky, které už v textu jsou (zakryl je prohlížeč), se nepřečíslují: nové pokračují od nejvyššího čísla
        for (const m of input.matchAll(/\[([^\[\]\d]+) (\d+)\]/g)) { const k = m[1] as Kind; if (!map[m[0]]) counters[k] = Math.max(counters[k] ?? 0, Number(m[2])); }
        let text = input;
        const low = fold(text);
        // 1) Známé údaje z kanceláře: jen ty, jejichž kmen se v textu vůbec vyskytuje (rychlé předfiltrování)
        const present = known.filter((full) => tokensOf(full).some((t) => low.includes(fold(stem(t)))));
        // 2) Odhad jmen v textu (pojistka pro lidi, které systém nezná)
        const guessed: string[] = [];
        if (opt.autoNames) {
            for (const m of text.matchAll(HONORIFIC)) guessed.push(m[1]);
            guessed.push(...suggestNames(text));
        }
        const people = [...new Set([...present, ...guessed.filter((g) => !present.some((p) => fold(p).includes(fold(g)) || fold(g).includes(fold(p))))])].sort((a, b) => b.length - a.length);
        for (const v of [...values].sort((a, b) => b.value.length - a.value.length)) {
            const re = new RegExp(esc(v.value.trim()).replace(/\s+/g, '\\s+'), 'giu');
            text = text.replace(re, (m) => tag(v.kind, m));
        }
        for (const full of people) text = hidePerson(text, full);
        // „[Osoba 1] [Osoba 1]“ (jméno a příjmení nahrazené zvlášť) stačí jednou
        text = text.replace(/(\[Osoba \d+\])(?:\s+\1)+/g, '$1');
        for (const [kind, re, ok] of RULES) text = text.replace(re, (m) => (ok && !ok(m) ? m : tag(kind, m)));
        return text;
    };
    const restore = (text: string) => restoreText(text, map);
    const restoreDeep = <T,>(value: T): T => {
        if (typeof value === 'string') return restore(value) as T;
        if (Array.isArray(value)) return value.map((v) => restoreDeep(v)) as T;
        if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, restoreDeep(v)])) as T;
        return value;
    };
    return { hide, restore, restoreDeep, map, counts: counters, total: () => TOTAL(counters) };
}

export function anonymizeText(input: string, people: string[] = []): Anonymized {
    const s = createShield({ people });
    const text = s.hide(input);
    return { text, map: s.map, counts: s.counts };
}

// Lidsky čitelný souhrn: „2 osoby, 1 rodné číslo“
export function shieldSummary(c: Partial<Record<Kind, number>>): string {
    const parts = Object.entries(c).filter(([, n]) => (n ?? 0) > 0).map(([k, n]) => `${k.toLowerCase()} ${n}×`);
    return parts.join(', ');
}

// Vrátí původní hodnoty za značky (např. v odpovědi od AI). Značky bez záznamu zůstanou, jak jsou.
export function restoreText(text: string, map: Record<string, string>): string {
    return text.replace(/\[[^\[\]\d]+ \d+\]/g, (t) => map[t] ?? t);
}

export const TOTAL = (c: Partial<Record<Kind, number>>) => Object.values(c).reduce((a, b) => a + (b ?? 0), 0);
