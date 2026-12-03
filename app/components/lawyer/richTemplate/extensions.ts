import { Extension, Node, mergeAttributes } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { OrderedList } from '@tiptap/extension-list';
import { TextStyleKit } from '@tiptap/extension-text-style';
import TextAlign from '@tiptap/extension-text-align';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';

// Odsazení a mezery odstavců ve twipech (1/20 bodu), stejně jako ve Wordu; v editoru se přepočtou na body
const tw = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? `${(v / 20).toFixed(2)}pt` : null);
const numAttr = (name: string) => ({ default: null, parseHTML: (el: HTMLElement) => { const v = el.getAttribute(`data-${name}`); return v === null ? null : Number(v); }, renderHTML: (a: Record<string, unknown>) => (typeof a[name] === 'number' ? { [`data-${name}`]: String(a[name]) } : {}) });

export const ParagraphFormat = Extension.create({
    name: 'paragraphFormat',
    addGlobalAttributes() {
        return [{
            types: ['paragraph', 'heading'],
            attributes: {
                indentLeft: { ...numAttr('indent-left'), renderHTML: (a: Record<string, unknown>) => (tw(a.indentLeft) ? { 'data-indent-left': String(a.indentLeft), style: `margin-left:${tw(a.indentLeft)}` } : {}) },
                indentFirst: { ...numAttr('indent-first'), renderHTML: (a: Record<string, unknown>) => (tw(a.indentFirst) ? { 'data-indent-first': String(a.indentFirst), style: `text-indent:${tw(a.indentFirst)}` } : {}) },
                spaceBefore: { ...numAttr('space-before'), renderHTML: (a: Record<string, unknown>) => (typeof a.spaceBefore === 'number' ? { 'data-space-before': String(a.spaceBefore), style: `margin-top:${tw(a.spaceBefore)}` } : {}) },
                spaceAfter: { ...numAttr('space-after'), renderHTML: (a: Record<string, unknown>) => (typeof a.spaceAfter === 'number' ? { 'data-space-after': String(a.spaceAfter), style: `margin-bottom:${tw(a.spaceAfter)}` } : {}) },
            },
        }];
    },
});

// Seznam s číslováním jako ve Wordu: 1. / a) / i. a vícestupňové 1.1.
export const RichOrderedList = OrderedList.extend({
    addAttributes() {
        return {
            ...this.parent?.(),
            fmt: { default: 'decimal', parseHTML: (el: HTMLElement) => el.getAttribute('data-fmt') ?? 'decimal', renderHTML: (a: Record<string, unknown>) => ({ 'data-fmt': String(a.fmt ?? 'decimal') }) },
            suffix: { default: '.', parseHTML: (el: HTMLElement) => el.getAttribute('data-suffix') ?? '.', renderHTML: (a: Record<string, unknown>) => ({ 'data-suffix': a.suffix === ')' ? ')' : '.' }) },
            legal: { default: false, parseHTML: (el: HTMLElement) => el.getAttribute('data-legal') === 'true', renderHTML: (a: Record<string, unknown>) => (a.legal ? { 'data-legal': 'true' } : {}) },
        };
    },
    renderHTML({ node, HTMLAttributes }) {
        const start = typeof node.attrs.start === 'number' ? node.attrs.start : 1;
        return ['ol', mergeAttributes(HTMLAttributes, { class: 'rt-ol', ...(start !== 1 ? { start: String(start) } : {}), style: `--rt-start:${start - 1}` }), 0];
    },
});

export const RichTable = Table.extend({
    addAttributes() {
        return { ...this.parent?.(), borders: { default: true, parseHTML: (el: HTMLElement) => el.getAttribute('data-borders') !== 'false', renderHTML: (a: Record<string, unknown>) => ({ 'data-borders': a.borders === false ? 'false' : 'true' }) } };
    },
});

export const PageBreak = Node.create({
    name: 'pageBreak', group: 'block', atom: true, selectable: true,
    parseHTML() { return [{ tag: 'div[data-page-break]' }]; },
    renderHTML() { return ['div', { 'data-page-break': 'true', class: 'rt-pagebreak', contenteditable: 'false' }, 'nová strana']; },
});

// Políčko k doplnění. Do dokumentu se vkládá tlačítkem, ne psaním závorek. Může mít formátování okolního textu (písmo, tučné…).
export const Field = Node.create({
    name: 'field', group: 'inline', inline: true, atom: true, selectable: true, marks: '_',
    addAttributes() {
        return {
            key: { default: 'pole', parseHTML: (el: HTMLElement) => el.getAttribute('data-key') ?? 'pole' },
            label: { default: 'Pole', parseHTML: (el: HTMLElement) => el.getAttribute('data-label') ?? 'Pole' },
            type: { default: 'text', parseHTML: (el: HTMLElement) => el.getAttribute('data-type') ?? 'text' },
        };
    },
    parseHTML() { return [{ tag: 'span[data-field]' }]; },
    renderHTML({ node, HTMLAttributes }) {
        return ['span', mergeAttributes(HTMLAttributes, { 'data-field': 'true', 'data-key': node.attrs.key, 'data-label': node.attrs.label, 'data-type': node.attrs.type, class: 'rt-field' }), String(node.attrs.label)];
    },
    renderText({ node }) { return `[${node.attrs.label}]`; },
});

export function richExtensions() {
    return [
        StarterKit.configure({ orderedList: false, blockquote: false, code: false, codeBlock: false, horizontalRule: false, link: false, heading: { levels: [1, 2, 3, 4] } }),
        RichOrderedList,
        TextStyleKit.configure({ backgroundColor: false, lineHeight: false }),
        TextAlign.configure({ types: ['heading', 'paragraph'], alignments: ['left', 'center', 'right', 'justify'] }),
        RichTable.configure({ resizable: true }), TableRow, TableHeader, TableCell,
        ParagraphFormat, PageBreak, Field,
    ];
}

// Záložní rodina písma, když není nainstalované (např. Calibri na Macu)
export const genericFor = (f: string) => (/arial|calibri|verdana|tahoma|helvet|segoe|trebuchet/i.test(f) ? 'sans-serif' : /courier|mono|consolas/i.test(f) ? 'monospace' : 'serif');
