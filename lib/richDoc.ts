// Formátovaný vzor dokumentu: obsah editoru (ProseMirror/Tiptap JSON) + výchozí písmo a stránka.
// Políčka k doplnění jsou uzly typu "field" (klíč, název, druh). Automatická políčka mají stejné klíče jako dosud
// (klient.jmeno, vec.nazev, datum…, viz AUTO_FIELDS v lib/templates.ts), takže se vyplňují ze spisu stejně jako starší vzory s {{polem}}.
import { AUTO_FIELDS, customLabel, todayCs } from './templates';

export type PMMark = { type: string; attrs?: Record<string, unknown> };
export type PMNode = { type: string; attrs?: Record<string, unknown>; content?: PMNode[]; marks?: PMMark[]; text?: string };

export type FieldType = 'text' | 'date' | 'amount' | 'number' | 'address' | 'birthno' | 'ico';
export const FIELD_TYPES: { id: FieldType; label: string; hint: string }[] = [
    { id: 'text', label: 'Text', hint: 'libovolný text' },
    { id: 'date', label: 'Datum', hint: 'vybere se v kalendáři, vloží se jako 1. 2. 2026' },
    { id: 'amount', label: 'Částka', hint: 'vloží se jako 12 345 Kč' },
    { id: 'number', label: 'Číslo', hint: 'jen číslice' },
    { id: 'address', label: 'Adresa', hint: 'víc řádků' },
    { id: 'birthno', label: 'Rodné číslo', hint: 've tvaru 900101/1234' },
    { id: 'ico', label: 'IČO', hint: 'osm číslic' },
];

export type PageSetup = { w: number; h: number; top: number; right: number; bottom: number; left: number };
// Všechny rozměry stránky a odsazení jsou v twipech (1/20 bodu), jako ve Wordu
export type DocDefaults = { fontFamily: string; fontSize: number; lineHeight: number; spaceAfter: number; page: PageSetup };
export type RichDoc = { v: 1; defaults: DocDefaults; doc: PMNode };

export const DEFAULT_PAGE: PageSetup = { w: 11906, h: 16838, top: 1418, right: 1417, bottom: 1418, left: 1417 };
export const DEFAULT_DEFAULTS: DocDefaults = { fontFamily: 'Times New Roman', fontSize: 12, lineHeight: 1.15, spaceAfter: 120, page: DEFAULT_PAGE };
export const FONT_FAMILIES = ['Times New Roman', 'Arial', 'Calibri', 'Cambria', 'Georgia', 'Garamond', 'Palatino Linotype', 'Verdana', 'Tahoma', 'Courier New'];
export const FONT_SIZES = [8, 9, 10, 10.5, 11, 12, 13, 14, 16, 18, 20, 24, 28];

export const para = (content: PMNode[] = [], attrs?: Record<string, unknown>): PMNode => ({ type: 'paragraph', ...(attrs ? { attrs } : {}), ...(content.length ? { content } : {}) });
export const textNode = (text: string, marks?: PMMark[]): PMNode => ({ type: 'text', text, ...(marks?.length ? { marks } : {}) });
export const emptyDoc = (): RichDoc => ({ v: 1, defaults: { ...DEFAULT_DEFAULTS }, doc: { type: 'doc', content: [para()] } });

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
// Obsah uložený v databázi je nedůvěryhodný vstup: ověří se tvar, jinak se dokument nepoužije
export function parseRichDoc(raw: unknown): RichDoc | null {
    if (!isRecord(raw) || raw.v !== 1 || !isRecord(raw.doc) || raw.doc.type !== 'doc') return null;
    const d = isRecord(raw.defaults) ? raw.defaults : {};
    const p = isRecord(d.page) ? d.page : {};
    const num = (v: unknown, fb: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fb);
    const page: PageSetup = { w: num(p.w, DEFAULT_PAGE.w, 4000, 30000), h: num(p.h, DEFAULT_PAGE.h, 4000, 40000), top: num(p.top, DEFAULT_PAGE.top, 0, 6000), right: num(p.right, DEFAULT_PAGE.right, 0, 6000), bottom: num(p.bottom, DEFAULT_PAGE.bottom, 0, 6000), left: num(p.left, DEFAULT_PAGE.left, 0, 6000) };
    return {
        v: 1,
        defaults: { fontFamily: typeof d.fontFamily === 'string' && d.fontFamily ? d.fontFamily.slice(0, 80) : DEFAULT_DEFAULTS.fontFamily, fontSize: num(d.fontSize, DEFAULT_DEFAULTS.fontSize, 6, 72), lineHeight: num(d.lineHeight, DEFAULT_DEFAULTS.lineHeight, 0.8, 3), spaceAfter: num(d.spaceAfter, DEFAULT_DEFAULTS.spaceAfter, 0, 1000), page },
        doc: raw.doc as unknown as PMNode,
    };
}

export function walk(node: PMNode, fn: (n: PMNode, parent: PMNode | null) => void, parent: PMNode | null = null) {
    fn(node, parent);
    node.content?.forEach((c) => walk(c, fn, node));
}

// ---------- políčka ----------
export type FieldDef = { key: string; label: string; type: FieldType; auto: boolean };
const AUTO = new Map(AUTO_FIELDS.map((f) => [f.key, f]));
export const isAutoKey = (key: string) => AUTO.has(key.toLowerCase());
export const FIELD_KEY_RE = /^[a-z0-9_.]{1,60}$/;

// Z názvu políčka vznikne klíč bez diakritiky a mezer: „Výše dluhu“ → vyse_dluhu
export function keyFromLabel(label: string): string {
    return label.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'pole';
}
export const fieldLabelOf = (key: string) => AUTO.get(key.toLowerCase())?.label ?? customLabel(key);
export const asFieldType = (t: unknown): FieldType => (FIELD_TYPES.some((f) => f.id === t) ? (t as FieldType) : 'text');

export function fieldNode(key: string, label?: string, type?: FieldType, marks?: PMMark[]): PMNode {
    const k = key.trim();
    return { type: 'field', attrs: { key: isAutoKey(k) ? k.toLowerCase() : k, label: label || fieldLabelOf(k), type: type ?? 'text' }, ...(marks?.length ? { marks } : {}) };
}

// Všechna políčka v dokumentu, bez opakování, v pořadí prvního výskytu (stejný klíč = jedno políčko)
export function fieldsInDoc(rd: RichDoc): { auto: FieldDef[]; custom: FieldDef[] } {
    const auto: FieldDef[] = []; const custom: FieldDef[] = []; const seen = new Set<string>();
    walk(rd.doc, (n) => {
        if (n.type !== 'field') return;
        const raw = String(n.attrs?.key ?? '').trim(); const key = isAutoKey(raw) ? raw.toLowerCase() : raw;
        if (!key || seen.has(key.toLowerCase())) return; seen.add(key.toLowerCase());
        const a = isAutoKey(key);
        const def: FieldDef = { key, label: a ? fieldLabelOf(key) : String(n.attrs?.label || customLabel(key)), type: a ? 'text' : asFieldType(n.attrs?.type), auto: a };
        (a ? auto : custom).push(def);
    });
    return { auto, custom };
}

// Hodnota z formuláře do tvaru, v jakém se vloží do dokumentu
export function formatValue(type: FieldType, raw: string): string {
    const v = raw.trim();
    if (!v) return '';
    if (type === 'date') { const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? todayCs(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12)) : v; }
    if (type === 'amount') {
        const n = Number(v.replace(/\s/g, '').replace(',', '.').replace(/kč$/i, ''));
        if (!Number.isFinite(n) || /[a-z]/i.test(v.replace(/kč$/i, ''))) return v;
        return `${n.toLocaleString('cs-CZ', { maximumFractionDigits: 2 }).replace(/[  ]/g, ' ')} Kč`;
    }
    if (type === 'birthno') { const d = v.replace(/\D/g, ''); return d.length === 10 || d.length === 9 ? `${d.slice(0, 6)}/${d.slice(6)}` : v; }
    return v;
}
export function validateValue(type: FieldType, raw: string): string | null {
    const v = raw.trim(); if (!v) return null;
    if (type === 'birthno') { const d = v.replace(/\D/g, ''); if (d.length !== 9 && d.length !== 10) return 'Rodné číslo má 9 nebo 10 číslic.'; if (d.length === 10 && Number(d) % 11 !== 0) return 'Rodné číslo nevychází podle kontrolního součtu. Zkontrolujte ho.'; }
    if (type === 'ico' && !/^\d{8}$/.test(v.replace(/\s/g, ''))) return 'IČO má osm číslic.';
    if (type === 'number' && !/^-?\d+([.,]\d+)?$/.test(v.replace(/\s/g, ''))) return 'Zadejte číslo.';
    return null;
}

// Dosadí hodnoty do políček. Vyplněné políčko se změní na text se stejným formátováním; nevyplněné zůstane políčkem (v náhledu i ve Wordu je vidět, co zbývá).
export function fillDoc(rd: RichDoc, auto: Record<string, string>, custom: Record<string, string>): PMNode {
    const customLower = Object.fromEntries(Object.entries(custom).map(([k, v]) => [k.toLowerCase(), v]));
    const fillInline = (n: PMNode): PMNode[] => {
        if (n.type !== 'field') return [n];
        const key = String(n.attrs?.key ?? '').trim().toLowerCase();
        const a = isAutoKey(key);
        const raw = (a ? auto[key] : customLower[key]) ?? '';
        const value = a ? raw.trim() : formatValue(asFieldType(n.attrs?.type), raw);
        if (!value) return [n];
        const out: PMNode[] = [];
        value.split('\n').forEach((line, i) => { if (i > 0) out.push({ type: 'hardBreak' }); if (line) out.push(textNode(line, n.marks)); });
        return out;
    };
    const rec = (n: PMNode): PMNode => (n.content ? { ...n, content: n.content.flatMap((c) => (n.type === 'paragraph' || n.type === 'heading' ? fillInline(rec(c)) : [rec(c)])) } : n);
    return rec(rd.doc);
}

export function remainingFields(filled: PMNode): FieldDef[] {
    const out = fieldsInDoc({ v: 1, defaults: DEFAULT_DEFAULTS, doc: filled });
    return [...out.auto, ...out.custom];
}

// ---------- návrhy míst k doplnění ----------
// Místa v textu, která vypadají jako prázdné políčko: podtržítka, tečky, hranaté závorky, VELKÁ PÍSMENA v závorkách
export type Suggestion = { start: number; end: number; text: string; label: string; kind: 'podtrzitka' | 'tecky' | 'zavorky' | 'slozene' };
const SUGGEST_RE = /(_{3,})|(\.{4,}|…{2,}|(?:\.\s?){5,})|\[([^\]\n]{1,60})\]|\{\{\s*([^{}\n]{1,60}?)\s*\}\}|<([A-ZÁ-Ž][^<>\n]{1,40})>/g;
export function suggestInText(text: string): Suggestion[] {
    const out: Suggestion[] = [];
    for (const m of text.matchAll(SUGGEST_RE)) {
        const start = m.index ?? 0; const end = start + m[0].length;
        if (m[1]) out.push({ start, end, text: m[0], label: '', kind: 'podtrzitka' });
        else if (m[2]) out.push({ start, end, text: m[0], label: '', kind: 'tecky' });
        else if (m[3] !== undefined) { const inner = m[3].trim(); if (inner && !/^\d+$/.test(inner)) out.push({ start, end, text: m[0], label: prettyLabel(inner), kind: 'zavorky' }); }
        else if (m[4]) out.push({ start, end, text: m[0], label: prettyLabel(m[4]), kind: 'slozene' });
        else if (m[5]) out.push({ start, end, text: m[0], label: prettyLabel(m[5]), kind: 'zavorky' });
    }
    return out;
}
const prettyLabel = (s: string) => { const t = s.trim().replace(/_/g, ' '); return t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t; };

// Název pro políčko z podtržítek: předchozí slova před místem („Datum narození: ______“ → „Datum narození“)
export function labelBefore(text: string, start: number): string {
    const before = text.slice(0, start).replace(/[\s:,;–-]+$/, '');
    const m = before.match(/([^\n.:;()]{2,40})$/);
    return m ? prettyLabel(m[1].trim()) : '';
}

// ---------- obyčejný text (pro hledání, počet polí a doplněk do Wordu) ----------
export const nodeText = (n: PMNode): string => (n.type === 'text' ? n.text ?? '' : n.type === 'field' ? `{{${n.attrs?.key}}}` : n.type === 'hardBreak' ? '\n' : (n.content ?? []).map(nodeText).join(''));

// Starší textové značení (viz lib/docx.ts) z dokumentu: slouží jako zrcadlo ve sloupci body pro doplněk do Wordu, hledání a seznam vzorů
export function docToLegacyBody(rd: RichDoc): string {
    const lines: string[] = [];
    const inline = (p: PMNode) => (p.content ?? []).map((c) => {
        const t = c.type === 'text' ? c.text ?? '' : c.type === 'field' ? `{{${c.attrs?.key}}}` : c.type === 'hardBreak' ? ' ' : '';
        return t && c.marks?.some((m) => m.type === 'bold') && c.type === 'text' && t.trim() && !t.includes('*') ? `**${t}**` : t;
    }).join('');
    const block = (n: PMNode, listPrefix = '', depth = 0) => {
        if (n.type === 'paragraph') { const t = inline(n); lines.push(listPrefix + t); }
        else if (n.type === 'heading') lines.push(`## ${inline(n)}`);
        else if (n.type === 'bulletList' || n.type === 'orderedList') (n.content ?? []).forEach((li, i) => (li.content ?? []).forEach((c, k) => (c.type === 'paragraph' && k === 0 ? lines.push(`${'  '.repeat(depth)}${n.type === 'bulletList' ? '- ' : `${i + 1}. `}${inline(c)}`) : block(c, '', depth + 1))));
        else if (n.type === 'table') (n.content ?? []).forEach((r) => lines.push(`| ${(r.content ?? []).map((c) => (c.content ?? []).map((b) => nodeText(b).replace(/\|/g, '/')).join(' ').trim()).join(' | ')} |`));
        else if (n.type === 'pageBreak') lines.push('::strana');
        else n.content?.forEach((c) => block(c, listPrefix, depth));
    };
    rd.doc.content?.forEach((n) => block(n));
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 60000);
}

// ---------- převod staršího textového vzoru do formátovaného dokumentu ----------
const FIELD_RE = /\{\{\s*([^{}\n]{1,60}?)\s*\}\}/g;
function inlineFromMarkup(text: string, base: PMMark[] = []): PMNode[] {
    const out: PMNode[] = [];
    for (const part of text.split(/(\*\*[^*]+\*\*)/g).filter((p) => p !== '')) {
        const bold = part.startsWith('**') && part.endsWith('**') && part.length > 4;
        const marks = bold ? [...base, { type: 'bold' }] : base;
        const content = bold ? part.slice(2, -2) : part;
        let last = 0;
        for (const m of content.matchAll(FIELD_RE)) {
            const at = m.index ?? 0;
            if (at > last) out.push(textNode(content.slice(last, at), marks));
            out.push(fieldNode(m[1].trim(), undefined, undefined, marks)); last = at + m[0].length;
        }
        if (last < content.length) out.push(textNode(content.slice(last), marks));
    }
    return out;
}

export function legacyToDoc(body: string): RichDoc {
    const lines = body.replace(/\r\n?/g, '\n').split('\n');
    const blocks: PMNode[] = []; let rows: string[][] = []; let bullets: PMNode[] = []; let blank = 0;
    const J = { textAlign: 'justify' };
    const flushRows = () => {
        if (!rows.length) return;
        const cols = Math.max(...rows.map((r) => r.length));
        blocks.push({ type: 'table', attrs: { borders: true }, content: rows.map((r, i) => ({ type: 'tableRow', content: Array.from({ length: cols }, (_, c) => ({ type: i === 0 ? 'tableHeader' : 'tableCell', content: [para(inlineFromMarkup(r[c] ?? '', i === 0 ? [{ type: 'bold' }] : []))] })) })) });
        rows = [];
    };
    const flushBullets = () => { if (bullets.length) { blocks.push({ type: 'bulletList', content: bullets }); bullets = []; } };
    for (const raw of lines) {
        const line = raw.replace(/\s+$/, '');
        if (/^\|.*\|$/.test(line.trim())) { flushBullets(); rows.push(line.trim().slice(1, -1).split('|').map((c) => c.trim())); blank = 0; continue; }
        flushRows();
        if (!line.trim()) { flushBullets(); blank += 1; if (blank === 1) blocks.push(para()); continue; }
        blank = 0;
        let m: RegExpMatchArray | null;
        if (line.startsWith('- ')) { bullets.push({ type: 'listItem', content: [para(inlineFromMarkup(line.slice(2)), J)] }); continue; }
        flushBullets();
        if (line.startsWith('# ')) blocks.push({ type: 'heading', attrs: { level: 1, textAlign: 'center' }, content: inlineFromMarkup(line.slice(2), [{ type: 'bold' }, { type: 'textStyle', attrs: { fontSize: '16pt' } }]) });
        else if (line.startsWith('## ')) blocks.push({ type: 'heading', attrs: { level: 2, textAlign: 'center' }, content: inlineFromMarkup(line.slice(3), [{ type: 'bold' }]) });
        else if (line.startsWith('>> ')) blocks.push(para(inlineFromMarkup(line.slice(3)), { textAlign: 'right' }));
        else if (line.trim() === '::strana') blocks.push({ type: 'pageBreak' });
        else if ((m = line.match(/^::podpisy\s+(.*)\|(.*)$/))) {
            const cell = (label: string): PMNode => ({ type: 'tableCell', content: [para([textNode('__________________________')], { textAlign: 'left', spaceBefore: 720 }), para(inlineFromMarkup(label), { textAlign: 'left' })] });
            blocks.push({ type: 'table', attrs: { borders: false }, content: [{ type: 'tableRow', content: [cell(m[1].trim()), cell(m[2].trim())] }] }, para());
        }
        else if ((m = line.match(/^(\d+(?:\.\d+)*\.|\d+(?:\.\d+)+)\s+(.*)$/)) && m[2]) { const two = /\d\.\d/.test(m[1]); blocks.push(para([textNode(`${m[1]}\t`), ...inlineFromMarkup(m[2])], { ...J, indentLeft: two ? 709 : 567, indentFirst: two ? -709 : -567 })); }
        else if ((m = line.match(/^([a-z]\))\s+(.*)$/))) blocks.push(para([textNode(`${m[1]}\t`), ...inlineFromMarkup(m[2])], { ...J, indentLeft: 1134, indentFirst: -425 }));
        else blocks.push(para(inlineFromMarkup(line), J));
    }
    flushRows(); flushBullets();
    return { v: 1, defaults: { ...DEFAULT_DEFAULTS, fontSize: 11.5 }, doc: { type: 'doc', content: blocks.length ? blocks : [para()] } };
}
