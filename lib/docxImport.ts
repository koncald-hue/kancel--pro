// Čtení souboru Word (.docx) do formátovaného vzoru (lib/richDoc.ts). Vlastní čtečka: zachová písmo, velikost, tučné/kurzívu/podtržení,
// zarovnání, odsazení, nadpisy, seznamy s číslováním (1., 1.1, a), i.), tabulky a velikost stránky. Styly Wordu se přepočítají do přímého formátování.
// Neprenáší se obrázky, záhlaví/zápatí, textová pole a poznámky pod čarou; import o nich vrátí upozornění.
import JSZip from 'jszip';
import { DEFAULT_DEFAULTS, DEFAULT_PAGE, fieldNode, para, textNode, type DocDefaults, type PMMark, type PMNode, type RichDoc } from './richDoc';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
type El = Element;

const kids = (el: El | null | undefined, name?: string): El[] => (el ? Array.from(el.children).filter((c) => c.namespaceURI === W && (!name || c.localName === name)) : []);
const kid = (el: El | null | undefined, name: string) => kids(el, name)[0] ?? null;
const attr = (el: El | null | undefined, name: string) => el?.getAttributeNS(W, name) ?? el?.getAttribute(`w:${name}`) ?? null;
const toggle = (el: El | null): boolean | undefined => { if (!el) return undefined; const v = attr(el, 'val'); return !(v === '0' || v === 'false' || v === 'off'); };
const intAttr = (el: El | null, name: string): number | undefined => { const v = attr(el, name); if (v === null || v === '') return undefined; const n = Number(v); return Number.isFinite(n) ? n : undefined; };

type RProps = { font?: string; size?: number; b?: boolean; i?: boolean; u?: boolean; strike?: boolean; color?: string };
type PProps = { jc?: string; left?: number; first?: number; before?: number; after?: number; line?: number; numId?: string; ilvl?: number; outline?: number; keepNext?: boolean; r: RProps };

function readR(rPr: El | null): RProps {
    if (!rPr) return {};
    const f = kid(rPr, 'rFonts'); const sz = intAttr(kid(rPr, 'sz'), 'val'); const u = kid(rPr, 'u'); const c = attr(kid(rPr, 'color'), 'val');
    return {
        font: f ? attr(f, 'ascii') ?? attr(f, 'hAnsi') ?? undefined : undefined, size: sz ? sz / 2 : undefined,
        b: toggle(kid(rPr, 'b')), i: toggle(kid(rPr, 'i')), u: u ? attr(u, 'val') !== 'none' : undefined, strike: toggle(kid(rPr, 'strike')),
        color: c && /^[0-9a-f]{6}$/i.test(c) ? c.toUpperCase() : undefined,
    };
}
const defined = <T extends object>(o: T): Partial<T> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
const mergeR = (a: RProps, b: RProps): RProps => ({ ...a, ...defined(b) });

function readP(pPr: El | null): PProps {
    const ind = kid(pPr, 'ind'); const sp = kid(pPr, 'spacing'); const num = kid(pPr, 'numPr'); const jc = attr(kid(pPr, 'jc'), 'val');
    const hanging = intAttr(ind, 'hanging'); const firstLine = intAttr(ind, 'firstLine');
    const outline = intAttr(kid(pPr, 'outlineLvl'), 'val');
    return defined({
        jc: jc ?? undefined, left: intAttr(ind, 'left') ?? intAttr(ind, 'start'), first: hanging ? -hanging : firstLine,
        before: intAttr(sp, 'before'), after: intAttr(sp, 'after'), line: intAttr(sp, 'line'),
        numId: num ? attr(kid(num, 'numId'), 'val') ?? undefined : undefined, ilvl: num ? intAttr(kid(num, 'ilvl'), 'val') : undefined,
        outline, keepNext: toggle(kid(pPr, 'keepNext')),
    }) as PProps & { r: RProps };
}

type Style = { dflt?: boolean; id: string; type: string; name: string; basedOn?: string; p: Partial<PProps>; r: RProps; borders?: boolean };
type NumLevel = { fmt: string; text: string; start: number };

export type ImportResult = { doc: RichDoc; warnings: string[] };

export async function importDocx(buf: ArrayBuffer): Promise<ImportResult> {
    let zip: JSZip;
    try { zip = await JSZip.loadAsync(buf); } catch { throw new Error('Soubor není platný dokument Word (.docx).'); }
    const docFile = zip.file('word/document.xml');
    if (!docFile) throw new Error('Soubor není platný dokument Word (.docx): chybí word/document.xml.');
    const parse = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml');
    const document_ = parse(await docFile.async('string'));
    if (document_.getElementsByTagName('parsererror').length) throw new Error('Dokument se nepodařilo přečíst (poškozený soubor).');
    const stylesXml = await zip.file('word/styles.xml')?.async('string');
    const numXml = await zip.file('word/numbering.xml')?.async('string');
    const warnings: string[] = [];
    if (zip.file(/^word\/media\//).length || /<w:drawing|<w:pict/.test(await docFile.async('string'))) warnings.push('Obrázky se nepřenesly.');
    if (zip.file(/^word\/(header|footer)\d*\.xml$/).length) warnings.push('Záhlaví a zápatí se nepřenesla; číslování stran se přidá při exportu do Wordu.');
    if (/<w:txbxContent/.test(await docFile.async('string'))) warnings.push('Text v textových polích se nepřenesl.');

    // --- styly ---
    const styles = new Map<string, Style>();
    let defR: RProps = {}; let defP: Partial<PProps> = {};
    if (stylesXml) {
        const sx = parse(stylesXml).documentElement;
        const dd = kid(sx, 'docDefaults');
        defR = readR(kid(kid(dd, 'rPrDefault'), 'rPr')); defP = readP(kid(kid(dd, 'pPrDefault'), 'pPr'));
        for (const s of kids(sx, 'style')) {
            const id = attr(s, 'styleId'); if (!id) continue;
            const tb = kid(kid(s, 'tblPr'), 'tblBorders');
            styles.set(id, { dflt: attr(s, 'default') === '1', id, type: attr(s, 'type') ?? 'paragraph', name: attr(kid(s, 'name'), 'val') ?? id, basedOn: attr(kid(s, 'basedOn'), 'val') ?? undefined, p: readP(kid(s, 'pPr')), r: readR(kid(s, 'rPr')), borders: tb ? kids(tb).some((b) => !['nil', 'none'].includes(attr(b, 'val') ?? 'none')) : undefined });
        }
    }
    const chain = (id: string | null | undefined): Style[] => { const out: Style[] = []; const seen = new Set<string>(); let cur = id ? styles.get(id) : undefined; while (cur && !seen.has(cur.id)) { seen.add(cur.id); out.unshift(cur); cur = cur.basedOn ? styles.get(cur.basedOn) : undefined; } return out; };
    const normalId = [...styles.values()].find((s) => s.type === 'paragraph' && s.dflt)?.id ?? 'Normal';
    const styleP = (id: string | null | undefined): Partial<PProps> => chain(id).reduce<Partial<PProps>>((a, s) => ({ ...a, ...defined(s.p) }), {});
    const styleR = (id: string | null | undefined): RProps => chain(id).reduce<RProps>((a, s) => mergeR(a, s.r), {});
    // styl odstavce přenáší do výsledku i vlastnosti písma ve svém pPr/rPr
    const baseR = mergeR(defR, styleR(normalId));
    const baseP = { ...defP, ...styleP(normalId) };

    // --- číslování ---
    const nums = new Map<string, string>(); const abstracts = new Map<string, Map<number, NumLevel>>();
    if (numXml) {
        const nx = parse(numXml).documentElement;
        for (const a of kids(nx, 'abstractNum')) {
            const lv = new Map<number, NumLevel>();
            for (const l of kids(a, 'lvl')) lv.set(intAttr(l, 'ilvl') ?? 0, { fmt: attr(kid(l, 'numFmt'), 'val') ?? 'decimal', text: attr(kid(l, 'lvlText'), 'val') ?? '%1.', start: intAttr(kid(l, 'start'), 'val') ?? 1 });
            abstracts.set(attr(a, 'abstractNumId') ?? '', lv);
        }
        for (const n of kids(nx, 'num')) nums.set(attr(n, 'numId') ?? '', attr(kid(n, 'abstractNumId'), 'val') ?? '');
    }
    const levelOf = (numId: string, ilvl: number): NumLevel | null => abstracts.get(nums.get(numId) ?? '')?.get(ilvl) ?? null;

    // --- výchozí hodnoty dokumentu ---
    const defaults: DocDefaults = {
        ...DEFAULT_DEFAULTS,
        fontFamily: baseR.font ?? DEFAULT_DEFAULTS.fontFamily, fontSize: baseR.size ?? 11,
        lineHeight: baseP.line ? Math.round((baseP.line / 240) * 100) / 100 : 1, spaceAfter: baseP.after ?? 0,
    };
    const body = kid(document_.documentElement, 'body');
    const sect = kids(body, 'sectPr').pop();
    if (sect) {
        const sz = kid(sect, 'pgSz'); const mar = kid(sect, 'pgMar');
        defaults.page = { w: intAttr(sz, 'w') ?? DEFAULT_PAGE.w, h: intAttr(sz, 'h') ?? DEFAULT_PAGE.h, top: Math.abs(intAttr(mar, 'top') ?? DEFAULT_PAGE.top), right: intAttr(mar, 'right') ?? DEFAULT_PAGE.right, bottom: Math.abs(intAttr(mar, 'bottom') ?? DEFAULT_PAGE.bottom), left: intAttr(mar, 'left') ?? DEFAULT_PAGE.left };
    }

    const marksFor = (r: RProps): PMMark[] => {
        const out: PMMark[] = [];
        if (r.b) out.push({ type: 'bold' }); if (r.i) out.push({ type: 'italic' }); if (r.u) out.push({ type: 'underline' }); if (r.strike) out.push({ type: 'strike' });
        const ts: Record<string, string> = {};
        if (r.font && r.font !== defaults.fontFamily) ts.fontFamily = r.font;
        if (r.size && r.size !== defaults.fontSize) ts.fontSize = `${r.size}pt`;
        if (r.color && r.color !== '000000') ts.color = `#${r.color}`;
        if (Object.keys(ts).length) out.push({ type: 'textStyle', attrs: ts });
        return out;
    };

    // --- odstavce ---
    const counters = new Map<string, number[]>();
    const bumpCounter = (numId: string, ilvl: number, start: number): number => {
        const arr = counters.get(numId) ?? []; counters.set(numId, arr);
        arr.length = Math.min(arr.length, ilvl + 1);
        for (let i = 0; i < ilvl; i++) if (arr[i] === undefined) arr[i] = 0;
        arr[ilvl] = arr[ilvl] === undefined ? start : arr[ilvl] + 1;
        return arr[ilvl];
    };

    function inlineOf(p: El, pStyleR: RProps): PMNode[] {
        const out: PMNode[] = []; let pageBreak = false;
        const push = (text: string, marks: PMMark[]) => { if (!text) return; const last = out[out.length - 1]; if (last?.type === 'text' && JSON.stringify(last.marks ?? []) === JSON.stringify(marks)) last.text += text; else out.push(textNode(text, marks)); };
        const run = (r: El) => {
            const direct = readR(kid(r, 'rPr'));
            const eff = mergeR(mergeR(baseR, pStyleR), mergeR(styleR(attr(kid(kid(r, 'rPr'), 'rStyle'), 'val')), direct));
            const marks = marksFor(eff);
            for (const c of kids(r)) {
                if (c.localName === 't') push(c.textContent ?? '', marks);
                else if (c.localName === 'tab') push('\t', marks);
                else if (c.localName === 'noBreakHyphen') push('-', marks);
                else if (c.localName === 'br') { if (attr(c, 'type') === 'page') pageBreak = true; else out.push({ type: 'hardBreak' }); }
            }
        };
        const visit = (el: El) => { for (const c of kids(el)) { if (c.localName === 'r') run(c); else if (['hyperlink', 'ins', 'smartTag', 'fldSimple', 'sdt', 'sdtContent'].includes(c.localName)) visit(c); } };
        visit(p);
        // {{pole}} v textu starších vzorů se změní na políčko
        const res: PMNode[] = [];
        for (const n of out) {
            if (n.type !== 'text' || !n.text?.includes('{{')) { res.push(n); continue; }
            let last = 0; const re = /\{\{\s*([^{}\n]{1,60}?)\s*\}\}/g;
            for (const m of n.text.matchAll(re)) { const at = m.index ?? 0; if (at > last) res.push(textNode(n.text.slice(last, at), n.marks)); res.push(fieldNode(m[1].trim(), undefined, undefined, n.marks)); last = at + m[0].length; }
            if (last < n.text.length) res.push(textNode(n.text.slice(last), n.marks));
        }
        if (pageBreak) res.push({ type: 'pageBreak' });
        return res;
    }

    type ListState = { numId: string; stack: { node: PMNode; ilvl: number }[] };
    const blocksOf = (container: El): PMNode[] => {
        const blocks: PMNode[] = []; let ls: ListState | null = null;
        const closeList = () => { ls = null; };
        for (const el of kids(container)) {
            if (el.localName === 'sdt') { const c = kid(el, 'sdtContent'); if (c) { closeList(); blocks.push(...blocksOf(c)); } continue; }
            if (el.localName === 'tbl') { closeList(); blocks.push(tableOf(el)); continue; }
            if (el.localName !== 'p') continue;
            const pPr = kid(el, 'pPr'); const sid = attr(kid(pPr, 'pStyle'), 'val');
            const st = chain(sid); const sP = styleP(sid); const dP = readP(pPr);
            const eff: Partial<PProps> = { ...baseP, ...sP, ...defined(dP) };
            const sR = styleR(sid);
            const nameStr = st.map((s) => s.name).join(' ');
            const hm = nameStr.match(/(?:heading|nadpis)\s*(\d)/i); const level = hm ? Math.min(4, Number(hm[1])) : eff.outline !== undefined && eff.outline < 4 ? eff.outline + 1 : 0;
            const attrs: Record<string, unknown> = {};
            const jc = eff.jc === 'both' || eff.jc === 'distribute' ? 'justify' : eff.jc === 'center' ? 'center' : eff.jc === 'right' || eff.jc === 'end' ? 'right' : '';
            if (jc) attrs.textAlign = jc;
            if (eff.before) attrs.spaceBefore = eff.before;
            if (eff.after !== undefined && eff.after !== defaults.spaceAfter) attrs.spaceAfter = eff.after;
            if (eff.keepNext && level) attrs.keepNext = true;
            let content = inlineOf(el, sR);
            const numId = eff.numId && eff.numId !== '0' ? eff.numId : undefined; const lvl = numId ? levelOf(numId, eff.ilvl ?? 0) : null;
            if (numId && lvl && lvl.fmt !== 'none') {
                const ilvl = eff.ilvl ?? 0;
                const n = bumpCounter(numId, ilvl, lvl.start);
                if (level) { // číslovaný nadpis: číslo se vypíše do textu
                    closeList();
                    const label = lvl.fmt === 'bullet' ? '' : `${lvl.text.replace(/%(\d)/g, (_, d) => String(d === String(ilvl + 1) ? n : (counters.get(numId)?.[Number(d) - 1] ?? 1)))}\t`;
                    if (label) content = [textNode(label), ...content];
                    blocks.push({ type: 'heading', attrs: { ...attrs, level }, content });
                    continue;
                }
                const bullet = lvl.fmt === 'bullet';
                const fmtMap: Record<string, string> = { decimal: 'decimal', lowerLetter: 'lowerLetter', upperLetter: 'upperLetter', lowerRoman: 'lowerRoman', upperRoman: 'upperRoman' };
                const listAttrs = (l: NumLevel, cur: number) => bullet ? {} : { fmt: fmtMap[l.fmt] ?? 'decimal', suffix: /\)\s*$/.test(l.text) ? ')' : '.', legal: (l.text.match(/%\d/g)?.length ?? 0) > 1, start: cur };
                const item: PMNode = { type: 'listItem', content: [para(content, attrs)] };
                const mk = (l: NumLevel, cur: number): PMNode => ({ type: bullet ? 'bulletList' : 'orderedList', ...(bullet ? {} : { attrs: listAttrs(l, cur) }), content: [] });
                if (!ls || ls.numId !== numId) {
                    const root = mk(lvl, n); root.content = [item]; blocks.push(root);
                    ls = { numId, stack: [{ node: root, ilvl }] };
                } else {
                    const stack = ls.stack;
                    while (stack.length > 1 && stack[stack.length - 1].ilvl > ilvl) stack.pop();
                    const top = stack[stack.length - 1];
                    if (ilvl > top.ilvl) {
                        const parentItem = top.node.content![top.node.content!.length - 1];
                        const nested = mk(lvl, n); nested.content = [item]; parentItem.content!.push(nested); stack.push({ node: nested, ilvl });
                    } else top.node.content!.push(item);
                }
                continue;
            }
            closeList();
            const ind: Record<string, unknown> = {};
            if (eff.left) ind.indentLeft = eff.left; if (eff.first) ind.indentFirst = eff.first;
            if (level) blocks.push({ type: 'heading', attrs: { ...attrs, ...ind, level }, content });
            else {
                const pb = content.filter((c) => c.type === 'pageBreak'); const rest = content.filter((c) => c.type !== 'pageBreak');
                blocks.push(para(rest, { ...attrs, ...ind })); pb.forEach((b) => blocks.push(b));
            }
        }
        return blocks;
    };

    function tableOf(tbl: El): PMNode {
        const tblPr = kid(tbl, 'tblPr'); const sid = attr(kid(tblPr, 'tblStyle'), 'val');
        const tb = kid(tblPr, 'tblBorders');
        const fromStyle = chain(sid).reduce<boolean | undefined>((a, s) => s.borders ?? a, undefined);
        const borders = tb ? kids(tb).some((b) => !['nil', 'none'].includes(attr(b, 'val') ?? 'none')) : (fromStyle ?? /grid/i.test(sid ?? '') );
        const grid = kids(kid(tbl, 'tblGrid'), 'gridCol').map((g) => intAttr(g, 'w') ?? 0);
        const rows: PMNode[] = [];
        for (const tr of kids(tbl, 'tr')) {
            const header = !!kid(kid(tr, 'trPr'), 'tblHeader');
            let col = 0; const cells: PMNode[] = [];
            for (const tc of kids(tr, 'tc')) {
                const tcPr = kid(tc, 'tcPr'); const span = intAttr(kid(tcPr, 'gridSpan'), 'val') ?? 1;
                const w = grid.slice(col, col + span); col += span;
                const widthPx = w.every((x) => x > 0) ? w.map((x) => Math.round(x / 15)) : null;
                const inner = blocksOf(tc);
                cells.push({ type: header ? 'tableHeader' : 'tableCell', attrs: { colspan: span, rowspan: 1, ...(widthPx ? { colwidth: widthPx } : {}) }, content: inner.length ? inner : [para()] });
            }
            if (cells.length) rows.push({ type: 'tableRow', content: cells });
        }
        return { type: 'table', attrs: { borders }, content: rows.length ? rows : [{ type: 'tableRow', content: [{ type: 'tableCell', content: [para()] }] }] };
    }

    const content = body ? blocksOf(body) : [];
    if (!content.length) throw new Error('V dokumentu není žádný text.');
    // Nadpisy a odstavce v seznamu nesmí zůstat po poslední tabulce bez odstavce (Tiptap potřebuje za tabulkou odstavec)
    if (content[content.length - 1].type === 'table') content.push(para());
    return { doc: { v: 1, defaults, doc: { type: 'doc', content } }, warnings };
}
