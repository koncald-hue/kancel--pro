// Formátovaný vzor (lib/richDoc.ts) do souboru Word (.docx). Písmo, velikost, tučné, odstavce, seznamy s číslováním a tabulky se přenesou.
// Nevyplněná políčka se vypíšou jako [Název] se žlutým zvýrazněním, aby bylo ve Wordu vidět, co zbývá doplnit.
import { esc, NS, packDocx } from './docx';
import { DEFAULT_PAGE, type PMMark, type PMNode, type RichDoc } from './richDoc';

type Ctx = { rd: RichDoc; abstracts: string[]; nums: string[]; textW: number };

const ptToHalf = (v: string | number | undefined) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '')); return Number.isFinite(n) && n > 0 ? Math.round(n * 2) : 0; };
const fontXml = (f: string) => `<w:rFonts w:ascii="${esc(f)}" w:hAnsi="${esc(f)}" w:eastAsia="${esc(f)}" w:cs="${esc(f)}"/>`;
const cleanFont = (f: unknown) => String(f ?? '').split(',')[0].replace(/["']/g, '').trim();

function rPr(marks: PMMark[] | undefined, extra = ''): string {
    let font = ''; let size = ''; let color = ''; let b = ''; let i = ''; let u = ''; let s = ''; let sup = '';
    for (const m of marks ?? []) {
        if (m.type === 'bold') b = '<w:b/><w:bCs/>';
        else if (m.type === 'italic') i = '<w:i/><w:iCs/>';
        else if (m.type === 'underline') u = '<w:u w:val="single"/>';
        else if (m.type === 'strike') s = '<w:strike/>';
        else if (m.type === 'superscript') sup = '<w:vertAlign w:val="superscript"/>';
        else if (m.type === 'subscript') sup = '<w:vertAlign w:val="subscript"/>';
        else if (m.type === 'textStyle') {
            const ff = cleanFont(m.attrs?.fontFamily); if (ff) font = fontXml(ff);
            const hs = ptToHalf(m.attrs?.fontSize as string | undefined); if (hs) size = `<w:sz w:val="${hs}"/><w:szCs w:val="${hs}"/>`;
            const c = String(m.attrs?.color ?? '').replace('#', ''); if (/^[0-9a-f]{6}$/i.test(c)) color = `<w:color w:val="${c.toUpperCase()}"/>`;
        }
    }
    const inner = `${font}${b}${i}${s}${color}${size}${extra}${u}${sup}`;
    return inner ? `<w:rPr>${inner}</w:rPr>` : '';
}

const runText = (text: string) => text.split('\t').map((p) => `<w:t xml:space="preserve">${esc(p)}</w:t>`).join('<w:tab/>');

function inlineXml(nodes: PMNode[] | undefined): string {
    return (nodes ?? []).map((n) => {
        if (n.type === 'text') return `<w:r>${rPr(n.marks)}${runText(n.text ?? '')}</w:r>`;
        if (n.type === 'hardBreak') return '<w:r><w:br/></w:r>';
        if (n.type === 'field') return `<w:r>${rPr(n.marks, '<w:highlight w:val="yellow"/>')}<w:t xml:space="preserve">[${esc(String(n.attrs?.label || n.attrs?.key || 'pole'))}]</w:t></w:r>`;
        return '';
    }).join('');
}

function pPr(n: PMNode, style: string | undefined, extra = ''): string {
    const a = n.attrs ?? {};
    const jc = a.textAlign === 'center' ? 'center' : a.textAlign === 'right' ? 'right' : a.textAlign === 'justify' ? 'both' : a.textAlign === 'left' ? 'left' : '';
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
    const left = num(a.indentLeft); const first = num(a.indentFirst); const before = num(a.spaceBefore); const after = num(a.spaceAfter);
    const ind = left !== null || first !== null ? `<w:ind w:left="${left ?? 0}" ${first !== null && first < 0 ? `w:hanging="${-first}"` : first ? `w:firstLine="${first}"` : ''}/>` : '';
    const sp = before !== null || after !== null ? `<w:spacing ${before !== null ? `w:before="${before}" ` : ''}${after !== null ? `w:after="${after}"` : ''}/>` : '';
    const inner = `${style ? `<w:pStyle w:val="${style}"/>` : ''}${a.keepNext ? '<w:keepNext/>' : ''}${extra}${sp}${ind}${jc ? `<w:jc w:val="${jc}"/>` : ''}`;
    return inner ? `<w:pPr>${inner}</w:pPr>` : '';
}

const fmtId = { decimal: 'decimal', lowerLetter: 'lowerLetter', upperLetter: 'upperLetter', lowerRoman: 'lowerRoman', upperRoman: 'upperRoman' } as const;
type ListAttrs = { ordered: boolean; fmt: string; suffix: string; legal: boolean; start: number };
const listAttrs = (n: PMNode): ListAttrs => ({ ordered: n.type === 'orderedList', fmt: fmtId[n.attrs?.fmt as keyof typeof fmtId] ?? 'decimal', suffix: n.attrs?.suffix === ')' ? ')' : '.', legal: n.attrs?.legal === true, start: typeof n.attrs?.start === 'number' && n.attrs.start > 0 ? Math.trunc(n.attrs.start) : 1 });

// Každý seznam nejvyšší úrovně dostane vlastní číslování (začíná od svého čísla); vnořené seznamy jsou jeho další úrovně
function registerList(top: PMNode, ctx: Ctx): number {
    const levels = new Map<number, ListAttrs>();
    const scan = (list: PMNode, depth: number) => {
        if (depth > 8) return;
        if (!levels.has(depth)) levels.set(depth, listAttrs(list));
        for (const li of list.content ?? []) for (const c of li.content ?? []) if (c.type === 'bulletList' || c.type === 'orderedList') scan(c, depth + 1);
    };
    scan(top, 0);
    const id = ctx.abstracts.length + 1;
    const lvls = Array.from({ length: 9 }, (_, l) => {
        const a = levels.get(l) ?? { ordered: true, fmt: 'decimal', suffix: '.', legal: false, start: 1 };
        const left = 567 * (l + 1);
        if (!a.ordered) return `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${l % 2 ? '–' : '•'}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${left}" w:hanging="360"/></w:pPr></w:lvl>`;
        const text = (a.legal && l > 0 ? Array.from({ length: l + 1 }, (_, i) => `%${i + 1}`).join('.') : `%${l + 1}`) + a.suffix;
        return `<w:lvl w:ilvl="${l}"><w:start w:val="${a.start}"/><w:numFmt w:val="${a.fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${left}" w:hanging="567"/></w:pPr></w:lvl>`;
    }).join('');
    ctx.abstracts.push(`<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="multilevel"/>${lvls}</w:abstractNum>`);
    ctx.nums.push(`<w:num w:numId="${id}"><w:abstractNumId w:val="${id}"/></w:num>`);
    return id;
}

function listXml(list: PMNode, ctx: Ctx, numId: number, depth: number): string {
    return (list.content ?? []).map((li) => (li.content ?? []).map((c, k) => {
        if (c.type === 'paragraph' || c.type === 'heading') return k === 0 || c.type === 'paragraph' ? `<w:p>${pPr(c, undefined, `<w:numPr><w:ilvl w:val="${Math.min(depth, 8)}"/><w:numId w:val="${numId}"/></w:numPr>`)}${inlineXml(c.content)}</w:p>` : blockXml(c, ctx);
        if (c.type === 'bulletList' || c.type === 'orderedList') return listXml(c, ctx, numId, depth + 1);
        return blockXml(c, ctx);
    }).join('')).join('');
}

const BORDER = (c: string) => `<w:top w:val="single" w:sz="4" w:color="${c}"/><w:left w:val="single" w:sz="4" w:color="${c}"/><w:bottom w:val="single" w:sz="4" w:color="${c}"/><w:right w:val="single" w:sz="4" w:color="${c}"/>`;
function tableXml(t: PMNode, ctx: Ctx): string {
    const rows = t.content ?? [];
    const cols = Math.max(1, ...rows.map((r) => (r.content ?? []).reduce((s, c) => s + (Number(c.attrs?.colspan) || 1), 0)));
    const first = rows[0]?.content ?? [];
    let widths: number[] = [];
    first.forEach((c) => { const span = Number(c.attrs?.colspan) || 1; const cw = Array.isArray(c.attrs?.colwidth) ? (c.attrs.colwidth as number[]) : []; for (let i = 0; i < span; i++) widths.push(cw[i] ? Math.round(cw[i] * 15) : 0); });
    if (widths.length !== cols || widths.some((w) => !w)) widths = Array.from({ length: cols }, () => Math.floor(ctx.textW / cols));
    const borders = t.attrs?.borders !== false;
    const grid = widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');
    const tr = rows.map((r) => {
        let col = 0;
        const cells = (r.content ?? []).map((c) => {
            const span = Number(c.attrs?.colspan) || 1;
            const w = widths.slice(col, col + span).reduce((s, x) => s + x, 0); col += span;
            const inner = (c.content ?? []).map((b) => blockXml(b, ctx)).join('') || '<w:p/>';
            return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${borders ? `<w:tcBorders>${BORDER('808080')}</w:tcBorders>` : ''}${c.type === 'tableHeader' && borders ? '<w:shd w:val="clear" w:color="auto" w:fill="E7E9F5"/>' : ''}</w:tcPr>${inner}</w:tc>`;
        }).join('');
        return `<w:tr><w:trPr><w:cantSplit/>${r.content?.[0]?.type === 'tableHeader' ? '<w:tblHeader/>' : ''}</w:trPr>${cells}</w:tr>`;
    }).join('');
    return `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((s, x) => s + x, 0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${tr}</w:tbl><w:p><w:pPr><w:spacing w:after="60"/></w:pPr></w:p>`;
}

function blockXml(n: PMNode, ctx: Ctx): string {
    switch (n.type) {
        case 'paragraph': return `<w:p>${pPr(n, undefined)}${inlineXml(n.content)}</w:p>`;
        case 'heading': { const lv = Math.min(4, Math.max(1, Number(n.attrs?.level) || 1)); return `<w:p>${pPr(n, `Heading${lv}`)}${inlineXml(n.content)}</w:p>`; }
        case 'bulletList': case 'orderedList': return listXml(n, ctx, registerList(n, ctx), 0);
        case 'table': return tableXml(n, ctx);
        case 'pageBreak': return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
        default: return (n.content ?? []).map((c) => blockXml(c, ctx)).join('');
    }
}

const hs = (pt: number) => Math.round(pt * 2);
function stylesXml(rd: RichDoc): string {
    const d = rd.defaults; const f = d.fontFamily;
    const heading = (lv: number) => `<w:style w:type="paragraph" w:styleId="Heading${lv}"><w:name w:val="heading ${lv}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:outlineLvl w:val="${lv - 1}"/></w:pPr></w:style>`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr>${fontXml(f)}<w:sz w:val="${hs(d.fontSize)}"/><w:szCs w:val="${hs(d.fontSize)}"/><w:lang w:val="cs-CZ" w:eastAsia="cs-CZ" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="${d.spaceAfter}" w:line="${Math.round(d.lineHeight * 240)}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${[1, 2, 3, 4].map(heading).join('')}<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0"/><w:jc w:val="center"/></w:pPr><w:rPr><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr></w:style></w:styles>`;
}

// doc: dokument po dosazení hodnot (fillDoc); bez něj se vyexportuje vzor tak, jak je
export async function buildDocxFromDoc(rd: RichDoc, doc: PMNode = rd.doc, opt: { title?: string; author?: string } = {}): Promise<Blob> {
    const p = { ...DEFAULT_PAGE, ...rd.defaults.page };
    const ctx: Ctx = { rd, abstracts: [], nums: [], textW: p.w - p.left - p.right };
    const bodyXml = (doc.content ?? []).map((n) => blockXml(n, ctx)).join('');
    const numberingXml = ctx.abstracts.length ? `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ${NS}>${ctx.abstracts.join('')}${ctx.nums.join('')}</w:numbering>` : undefined;
    const sectXml = `<w:sectPr><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="${p.w}" w:h="${p.h}"/><w:pgMar w:top="${p.top}" w:right="${p.right}" w:bottom="${p.bottom}" w:left="${p.left}" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr>`;
    return packDocx({ bodyXml, sectXml, stylesXml: stylesXml(rd), numberingXml, title: opt.title ?? '', author: opt.author });
}
