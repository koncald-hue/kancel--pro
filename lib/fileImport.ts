// Import vzoru z nahraného souboru. .docx se čte celé (formát, seznamy, tabulky), .odt základně, PDF a text jen jako text po odstavcích.
// Starý binární .doc se bez Wordu spolehlivě přečíst nedá: uživatel ho uloží jako .docx.
import { importDocx, type ImportResult } from './docxImport';
import { DEFAULT_DEFAULTS, para, textNode, type PMMark, type PMNode, type RichDoc } from './richDoc';

export const IMPORT_ACCEPT = '.docx,.odt,.pdf,.txt,.rtf,.doc';
export const MAX_IMPORT_BYTES = 15 * 1024 * 1024;
const ext = (n: string) => n.split('.').pop()?.toLowerCase() ?? '';
const readBuf = (f: Blob) => new Promise<ArrayBuffer>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as ArrayBuffer); r.onerror = () => rej(new Error('Soubor se nepodařilo načíst.')); r.readAsArrayBuffer(f); });

export function textToDoc(text: string): RichDoc {
    const blocks = text.replace(/\r\n?/g, '\n').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean).map((b) => para(b.split('\n').flatMap((l, i): PMNode[] => (i ? [{ type: 'hardBreak' }, textNode(l)] : [textNode(l)])).filter((n) => n.type !== 'text' || n.text)));
    return { v: 1, defaults: { ...DEFAULT_DEFAULTS }, doc: { type: 'doc', content: blocks.length ? blocks : [para()] } };
}

async function importOdt(buf: ArrayBuffer): Promise<ImportResult> {
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(buf).catch(() => { throw new Error('Soubor není platný dokument .odt.'); });
    const xml = await zip.file('content.xml')?.async('string');
    if (!xml) throw new Error('Soubor není platný dokument .odt.');
    const dom = new DOMParser().parseFromString(xml, 'application/xml');
    const T = 'urn:oasis:names:tc:opendocument:xmlns:text:1.0'; const S = 'urn:oasis:names:tc:opendocument:xmlns:style:1.0'; const F = 'urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0'; const TB = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0';
    const styleMarks = new Map<string, PMMark[]>();
    for (const s of Array.from(dom.getElementsByTagNameNS(S, 'style'))) {
        const name = s.getAttributeNS(S, 'name'); const tp = s.getElementsByTagNameNS(S, 'text-properties')[0]; if (!name || !tp) continue;
        const marks: PMMark[] = []; const ts: Record<string, string> = {};
        if (tp.getAttributeNS(F, 'font-weight') === 'bold') marks.push({ type: 'bold' });
        if (tp.getAttributeNS(F, 'font-style') === 'italic') marks.push({ type: 'italic' });
        const u = tp.getAttributeNS(S, 'text-underline-style'); if (u && u !== 'none') marks.push({ type: 'underline' });
        const fs = tp.getAttributeNS(F, 'font-size'); if (fs?.endsWith('pt')) ts.fontSize = fs;
        const ff = tp.getAttributeNS(S, 'font-name') ?? tp.getAttributeNS(F, 'font-family'); if (ff) ts.fontFamily = ff.replace(/'/g, '');
        if (Object.keys(ts).length) marks.push({ type: 'textStyle', attrs: ts });
        styleMarks.set(name, marks);
    }
    const inline = (el: Element, marks: PMMark[], out: PMNode[]) => {
        for (const n of Array.from(el.childNodes)) {
            if (n.nodeType === 3) { if (n.textContent) out.push(textNode(n.textContent, marks)); continue; }
            const c = n as Element;
            if (c.namespaceURI !== T) continue;
            if (c.localName === 'span' || c.localName === 'a') inline(c, [...marks, ...(styleMarks.get(c.getAttributeNS(T, 'style-name') ?? '') ?? [])], out);
            else if (c.localName === 's') out.push(textNode(' '.repeat(Number(c.getAttributeNS(T, 'c')) || 1), marks));
            else if (c.localName === 'tab') out.push(textNode('\t', marks));
            else if (c.localName === 'line-break') out.push({ type: 'hardBreak' });
        }
    };
    const merge = (nodes: PMNode[]) => nodes.filter((n) => n.type !== 'text' || n.text);
    const blocks = (parent: Element): PMNode[] => {
        const out: PMNode[] = [];
        for (const c of Array.from(parent.children)) {
            if (c.namespaceURI === T && (c.localName === 'p' || c.localName === 'h')) { const nodes: PMNode[] = []; inline(c, styleMarks.get(c.getAttributeNS(T, 'style-name') ?? '') ?? [], nodes); out.push(c.localName === 'h' ? { type: 'heading', attrs: { level: Math.min(4, Number(c.getAttributeNS(T, 'outline-level')) || 1) }, content: merge(nodes) } : para(merge(nodes))); }
            else if (c.namespaceURI === T && c.localName === 'list') {
                const ordered = /^N|Num/i.test(c.getAttributeNS(T, 'style-name') ?? '') && !/Bullet/i.test(c.getAttributeNS(T, 'style-name') ?? '');
                const items = Array.from(c.children).filter((i) => i.localName === 'list-item').map((i) => { const inner = blocks(i); return { type: 'listItem', content: inner.length ? inner : [para()] } as PMNode; });
                if (items.length) out.push({ type: ordered ? 'orderedList' : 'bulletList', content: items });
            }
            else if (c.namespaceURI === TB && c.localName === 'table') {
                const rows = Array.from(c.getElementsByTagNameNS(TB, 'table-row')).map((r, ri) => ({ type: 'tableRow', content: Array.from(r.children).filter((x) => x.localName === 'table-cell').map((cell) => { const inner = blocks(cell); return { type: ri === 0 ? 'tableHeader' : 'tableCell', content: inner.length ? inner : [para()] } as PMNode; }) } as PMNode)).filter((r) => r.content?.length);
                if (rows.length) out.push({ type: 'table', attrs: { borders: true }, content: rows }, para());
            }
            else out.push(...blocks(c));
        }
        return out;
    };
    const body = dom.getElementsByTagNameNS('urn:oasis:names:tc:opendocument:xmlns:office:1.0', 'text')[0];
    const content = body ? blocks(body) : [];
    if (!content.length) throw new Error('V dokumentu není žádný text.');
    return { doc: { v: 1, defaults: { ...DEFAULT_DEFAULTS }, doc: { type: 'doc', content } }, warnings: ['Soubor .odt se čte základně: přenesl se text, nadpisy, seznamy a tabulky. Pro věrný přenos formátu uložte dokument jako .docx.'] };
}

async function importPdf(buf: ArrayBuffer): Promise<ImportResult> {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise.catch((e: { name?: string }) => { throw new Error(e?.name === 'PasswordException' ? 'PDF je chráněné heslem.' : 'PDF se nepodařilo přečíst.'); });
    const paras: string[] = [];
    for (let p = 1; p <= Math.min(pdf.numPages, 60); p++) {
        const items = (await (await pdf.getPage(p)).getTextContent()).items.filter((i): i is typeof i & { str: string; transform: number[]; height: number } => 'str' in i);
        const lines: { y: number; h: number; text: string }[] = [];
        for (const it of [...items].sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4])) {
            const y = it.transform[5]; const last = lines[lines.length - 1];
            if (last && Math.abs(last.y - y) < 2) last.text += (last.text.endsWith(' ') || it.str.startsWith(' ') ? '' : ' ') + it.str; else lines.push({ y, h: it.height || 10, text: it.str });
        }
        let cur: string[] = []; let prev: { y: number; h: number } | null = null;
        for (const l of lines) {
            if (!l.text.trim()) continue;
            if (prev && prev.y - l.y > prev.h * 1.7 && cur.length) { paras.push(cur.join(' ')); cur = []; }
            cur.push(l.text.trim()); prev = l;
        }
        if (cur.length) paras.push(cur.join(' '));
    }
    if (!paras.join('').trim()) throw new Error('PDF neobsahuje textovou vrstvu (je to sken). Nahrajte dokument ve Wordu.');
    return { doc: textToDoc(paras.join('\n\n')), warnings: ['PDF se přečetlo jen jako text po odstavcích, bez formátování. Pro věrný přenos nahrajte původní .docx.'] };
}

export async function importFile(file: File): Promise<ImportResult> {
    if (file.size > MAX_IMPORT_BYTES) throw new Error('Soubor je příliš velký (nejvýš 15 MB).');
    const e = ext(file.name);
    if (e === 'docx') return importDocx(await readBuf(file));
    if (e === 'odt') return importOdt(await readBuf(file));
    if (e === 'pdf') return importPdf(await readBuf(file));
    if (e === 'txt') return { doc: textToDoc(new TextDecoder('utf-8').decode(new Uint8Array(await readBuf(file)))), warnings: [] };
    if (e === 'doc' || e === 'rtf') throw new Error('Starý formát .doc / .rtf se nedá spolehlivě přečíst. Otevřete dokument ve Wordu, uložte ho jako .docx a nahrajte znovu.');
    throw new Error('Nepodporovaný soubor. Nahrajte .docx (doporučeno), .odt, .pdf nebo .txt.');
}
