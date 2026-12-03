'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, IndentDecrease, IndentIncrease, Italic, List, ListOrdered, Redo2, SeparatorHorizontal, Strikethrough, Table2, Tag, Trash2, Underline, Undo2 } from 'lucide-react';
import { AUTO_FIELDS } from '@/lib/templates';
import { FIELD_TYPES, FONT_FAMILIES, FONT_SIZES, asFieldType, fieldsInDoc, isAutoKey, keyFromLabel, labelBefore, suggestInText, type FieldType, type PMNode, type RichDoc } from '@/lib/richDoc';
import { ghostBtn, inputCls } from '../../situation/caseUi';
import { richExtensions, genericFor } from './extensions';
import './richTemplate.css';

type FieldInit = { label: string; type: FieldType; key: string | null; auto: boolean; text: string; range: { from: number; to: number } | null; edit: boolean };
type Sug = { from: number; to: number; text: string; label: string; kind: string; ctx: string };

const LIST_FORMATS = [
    { id: '1.', label: '1. 2. 3.', fmt: 'decimal', suffix: '.', legal: false },
    { id: '1)', label: '1) 2) 3)', fmt: 'decimal', suffix: ')', legal: false },
    { id: '1.1', label: '1. / 1.1. / 1.1.1.', fmt: 'decimal', suffix: '.', legal: true },
    { id: 'a)', label: 'a) b) c)', fmt: 'lowerLetter', suffix: ')', legal: false },
    { id: 'a.', label: 'a. b. c.', fmt: 'lowerLetter', suffix: '.', legal: false },
    { id: 'A.', label: 'A. B. C.', fmt: 'upperLetter', suffix: '.', legal: false },
    { id: 'i.', label: 'i. ii. iii.', fmt: 'lowerRoman', suffix: '.', legal: false },
    { id: 'I.', label: 'I. II. III.', fmt: 'upperRoman', suffix: '.', legal: false },
];
const GROUPS = ['Klient', 'Věc', 'Protistrana', 'Advokát', 'Obecné'] as const;
const stripPt = (v: unknown) => { const n = parseFloat(String(v ?? '')); return Number.isFinite(n) ? n : null; };
const firstFont = (v: unknown) => String(v ?? '').split(',')[0].replace(/["']/g, '').trim();

const tbtn = (on: boolean) => `inline-flex h-8 min-w-8 items-center justify-center rounded-md px-1.5 text-sm font-semibold cursor-pointer disabled:opacity-40 ${on ? 'bg-indigo-100 text-indigo-900' : 'text-slate-700 hover:bg-slate-100'}`;

// Formátovaný editor vzoru: písmo a velikost, tučné/kurzíva/podtržení, zarovnání, nadpisy, seznamy a číslování, tabulky
// a políčka k doplnění, která se vkládají tlačítkem na místo kurzoru (nebo z vybraného textu), nikdy psaním závorek.
const noop = () => () => {};
// Editor se vykresluje až v prohlížeči (Tiptap při vykreslení na serveru používá náhodná čísla, což Next při předrenderu nepřipustí)
export default function RichTemplateEditor(props: { initial: RichDoc; onChange: (rd: RichDoc) => void }) {
    const client = useSyncExternalStore(noop, () => true, () => false);
    return client ? <EditorInner {...props} /> : <p className="text-sm text-slate-500" role="status">Načítám editor…</p>;
}

function EditorInner({ initial, onChange }: { initial: RichDoc; onChange: (rd: RichDoc) => void }) {
    const [defaults, setDefaults] = useState(initial.defaults);
    const defaultsRef = useRef(defaults);
    const [fieldInit, setFieldInit] = useState<FieldInit | null>(null);
    const [tick, setTick] = useState(0);
    const onChangeRef = useRef(onChange);
    useEffect(() => { onChangeRef.current = onChange; defaultsRef.current = defaults; });

    const editor = useEditor({
        extensions: richExtensions(),
        content: initial.doc,
        immediatelyRender: false,
        editorProps: { attributes: { 'aria-label': 'Text vzoru', role: 'textbox', 'aria-multiline': 'true' } },
        onUpdate: ({ editor: e }) => { onChangeRef.current({ v: 1, defaults: defaultsRef.current, doc: e.getJSON() as PMNode }); setTick((t) => t + 1); },
    });

    useEffect(() => { if (editor) onChangeRef.current({ v: 1, defaults, doc: editor.getJSON() as PMNode }); }, [defaults, editor]);

    // Návrhy z textu: podtržítka, tečky, [závorky]
    const sugs = useMemo<Sug[]>(() => {
        if (!editor) return [];
        const out: Sug[] = [];
        editor.state.doc.descendants((node, pos) => {
            if (out.length >= 60 || !node.isText || !node.text) return;
            for (const s of suggestInText(node.text)) {
                const from = pos + s.start; const to = pos + s.end;
                const $p = editor.state.doc.resolve(from); const full = $p.parent.textBetween(0, $p.parent.content.size, undefined, '▪'); const off = from - $p.start();
                out.push({ from, to, text: s.text, label: s.label || labelBefore(full, Math.max(0, off)), kind: s.kind, ctx: full.slice(Math.max(0, off - 30), off + s.text.length + 20).replace(/\s+/g, ' ') });
            }
        });
        return out;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [editor, tick]);

    // Stav lišty (tučné, zarovnání…) se přepočítá při každé změně výběru nebo obsahu
    const [, bump] = useState(0);
    useEffect(() => { if (!editor) return; const f = () => bump((n) => n + 1); editor.on('transaction', f); return () => { editor.off('transaction', f); }; }, [editor]);
    const e0 = editor;
    const st = !e0 ? null : {
        bold: e0.isActive('bold'), italic: e0.isActive('italic'), underline: e0.isActive('underline'), strike: e0.isActive('strike'),
        bullet: e0.isActive('bulletList'), ordered: e0.isActive('orderedList'), table: e0.isActive('table'), field: e0.isActive('field'),
        align: (['left', 'center', 'right', 'justify'] as const).find((a) => e0.isActive({ textAlign: a })) ?? null,
        heading: ([1, 2, 3] as const).find((l) => e0.isActive('heading', { level: l })) ?? 0,
        font: firstFont(e0.getAttributes('textStyle').fontFamily), size: stripPt(e0.getAttributes('textStyle').fontSize),
        list: e0.getAttributes('orderedList'), canUndo: e0.can().undo(), canRedo: e0.can().redo(),
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
    const used = useMemo(() => { const set = new Set<string>(); const rec = (n: PMNode) => { n.marks?.forEach((m) => { const f = firstFont(m.attrs?.fontFamily); if (m.type === 'textStyle' && f) set.add(f); }); n.content?.forEach(rec); }; if (editor) rec(editor.getJSON() as PMNode); return set; }, [editor, tick]);
    const fontOptions = useMemo(() => Array.from(new Set([defaults.fontFamily, ...FONT_FAMILIES, ...used])), [defaults.fontFamily, used]);
    const fields = useMemo(() => (editor ? fieldsInDoc({ v: 1, defaults, doc: editor.getJSON() as PMNode }) : { auto: [], custom: [] }), [editor, defaults, tick]); // eslint-disable-line react-hooks/exhaustive-deps

    if (!editor || !st) return <p className="text-sm text-slate-500" role="status">Načítám editor…</p>;

    const setFont = (f: string) => { if (f === defaults.fontFamily) editor.chain().focus().unsetFontFamily().run(); else editor.chain().focus().setFontFamily(f).run(); };
    const setSize = (v: string) => { const n = Number(v); if (!n) return; if (n === defaults.fontSize) editor.chain().focus().unsetFontSize().run(); else editor.chain().focus().setFontSize(`${n}pt`).run(); };
    function blockStyle(v: string) {
        const lv = Number(v); const sz = { 1: '16pt', 2: '14pt', 3: '12pt' }[lv as 1 | 2 | 3];
        const { $from } = editor!.state.selection; const from = $from.start(); const to = $from.end();
        const c = editor!.chain().focus();
        if (!lv) c.setParagraph().setTextSelection({ from, to }).unsetBold().unsetFontSize().run();
        else c.setHeading({ level: lv as 1 | 2 | 3 }).setTextSelection({ from, to }).setBold().setFontSize(sz!).run();
    }
    function indent(dir: 1 | -1) {
        const c = editor!.chain().focus();
        if (editor!.isActive('listItem')) { (dir > 0 ? c.sinkListItem('listItem') : c.liftListItem('listItem')).run(); return; }
        const type = editor!.isActive('heading') ? 'heading' : 'paragraph';
        const cur = Number(editor!.getAttributes(type).indentLeft) || 0;
        c.updateAttributes(type, { indentLeft: Math.max(0, cur + dir * 567) || null, indentFirst: null }).run();
    }
    function listFormat(id: string) {
        const f = LIST_FORMATS.find((x) => x.id === id)!;
        if (!editor!.isActive('orderedList')) editor!.chain().focus().toggleOrderedList().run();
        editor!.chain().focus().updateAttributes('orderedList', { fmt: f.fmt, suffix: f.suffix, legal: f.legal }).run();
    }
    const curListFmt = LIST_FORMATS.find((f) => f.fmt === st.list?.fmt && f.suffix === st.list?.suffix && f.legal === !!st.list?.legal)?.id ?? '1.';

    // --- políčka ---
    function openFieldDialog(range?: { from: number; to: number }, label = '') {
        const sel = range ?? { from: editor!.state.selection.from, to: editor!.state.selection.to };
        const text = sel.from === sel.to ? '' : editor!.state.doc.textBetween(sel.from, sel.to, ' ');
        if (range) editor!.chain().setTextSelection(range).run();
        const clean = text.replace(/^[_.…\s[\]{}<>]+|[_.…\s[\]{}<>]+$/g, '').trim();
        setFieldInit({ label: label || (clean.length > 0 && clean.length <= 40 ? clean : ''), type: 'text', key: null, auto: false, text, range: sel, edit: false });
    }
    function editSelectedField() {
        const n = editor!.state.selection;
        const node = (n as unknown as { node?: { type: { name: string }; attrs: Record<string, unknown> } }).node;
        if (!node || node.type.name !== 'field') return;
        const key = String(node.attrs.key);
        setFieldInit({ label: String(node.attrs.label), type: asFieldType(node.attrs.type), key, auto: isAutoKey(key), text: '', range: null, edit: true });
    }
    function applyField(res: { key: string; label: string; type: FieldType; replaceSame: boolean }) {
        const fi = fieldInit; if (!fi) return;
        const attrs = { key: res.key, label: res.label, type: res.type };
        if (fi.edit && fi.key) {
            // změna názvu a druhu se projeví u všech výskytů stejného políčka
            const { tr } = editor!.state;
            editor!.state.doc.descendants((node, pos) => { if (node.type.name === 'field' && String(node.attrs.key).toLowerCase() === fi.key!.toLowerCase()) tr.setNodeMarkup(pos, undefined, attrs); });
            editor!.view.dispatch(tr);
        } else {
            const range = fi.range ?? { from: editor!.state.selection.from, to: editor!.state.selection.to };
            const marks = editor!.state.doc.resolve(range.from === range.to ? range.from : range.from + 1).marks().map((m) => ({ type: m.type.name, attrs: m.attrs }));
            const node = { type: 'field', attrs, ...(marks.length ? { marks } : {}) };
            const hits: { from: number; to: number }[] = [{ from: range.from, to: range.to }];
            const needle = fi.text.trim();
            if (res.replaceSame && needle.length > 1) {
                editor!.state.doc.descendants((n, pos) => { if (!n.isText || !n.text) return; let at = n.text.indexOf(needle); while (at >= 0) { const f = pos + at; if (f !== range.from) hits.push({ from: f, to: f + needle.length }); at = n.text.indexOf(needle, at + needle.length); } });
            }
            hits.sort((a, b) => b.from - a.from);
            const chain = editor!.chain().focus();
            for (const h of hits) chain.insertContentAt(h, node);
            chain.run();
        }
        setFieldInit(null); setTick((t) => t + 1);
    }
    const sameCount = (text: string) => { const t = text.trim(); if (t.length < 2) return 0; let n = 0; editor.state.doc.descendants((nd) => { if (nd.isText && nd.text) n += nd.text.split(t).length - 1; }); return n; };

    const pageW = Math.round((defaults.page.w / 20) * (96 / 72)); const pad = (v: number) => Math.round((v / 20) * (96 / 72));
    const sheetStyle = { maxWidth: pageW, padding: `${pad(defaults.page.top)}px ${pad(defaults.page.right)}px ${pad(defaults.page.bottom)}px ${pad(defaults.page.left)}px`, ['--rt-font' as string]: `"${defaults.fontFamily}"`, ['--rt-generic' as string]: genericFor(defaults.fontFamily), ['--rt-size' as string]: `${defaults.fontSize}pt`, ['--rt-line' as string]: String(defaults.lineHeight), ['--rt-after' as string]: `${defaults.spaceAfter / 20}pt` } as React.CSSProperties;

    return (
        <div className="space-y-3">
            <div className="sticky top-0 z-10 space-y-1 rounded-xl border border-slate-200 bg-white/95 p-2 shadow-sm backdrop-blur" role="toolbar" aria-label="Formátování">
                <div className="flex flex-wrap items-center gap-1">
                    <select value={st.font || defaults.fontFamily} onChange={(e) => setFont(e.target.value)} aria-label="Písmo" className={`${inputCls} !w-44 !py-1 text-sm`}>{fontOptions.map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}</select>
                    <select value={String(st.size ?? defaults.fontSize)} onChange={(e) => setSize(e.target.value)} aria-label="Velikost písma" className={`${inputCls} !w-20 !py-1 text-sm`}>{Array.from(new Set([...FONT_SIZES, defaults.fontSize, ...(st.size ? [st.size] : [])])).sort((a, b) => a - b).map((s) => <option key={s} value={s}>{s} b.</option>)}</select>
                    <select value={String(st.heading)} onChange={(e) => blockStyle(e.target.value)} aria-label="Styl odstavce" className={`${inputCls} !w-32 !py-1 text-sm`}><option value="0">Běžný text</option><option value="1">Nadpis 1</option><option value="2">Nadpis 2</option><option value="3">Nadpis 3</option></select>
                    <span className="mx-1 h-5 w-px bg-slate-200" />
                    <button type="button" aria-label="Tučně" title="Tučně (Ctrl+B)" aria-pressed={st.bold} onClick={() => editor.chain().focus().toggleBold().run()} className={tbtn(st.bold)}><Bold size={16} /></button>
                    <button type="button" aria-label="Kurzíva" title="Kurzíva (Ctrl+I)" aria-pressed={st.italic} onClick={() => editor.chain().focus().toggleItalic().run()} className={tbtn(st.italic)}><Italic size={16} /></button>
                    <button type="button" aria-label="Podtržení" title="Podtržení (Ctrl+U)" aria-pressed={st.underline} onClick={() => editor.chain().focus().toggleUnderline().run()} className={tbtn(st.underline)}><Underline size={16} /></button>
                    <button type="button" aria-label="Přeškrtnutí" aria-pressed={st.strike} onClick={() => editor.chain().focus().toggleStrike().run()} className={tbtn(st.strike)}><Strikethrough size={16} /></button>
                    <span className="mx-1 h-5 w-px bg-slate-200" />
                    {([['left', AlignLeft, 'Vlevo'], ['center', AlignCenter, 'Na střed'], ['right', AlignRight, 'Vpravo'], ['justify', AlignJustify, 'Do bloku']] as const).map(([a, Icon, l]) => <button key={a} type="button" aria-label={l} title={l} aria-pressed={st.align === a} onClick={() => editor.chain().focus().setTextAlign(a).run()} className={tbtn(st.align === a)}><Icon size={16} /></button>)}
                    <span className="mx-1 h-5 w-px bg-slate-200" />
                    <button type="button" aria-label="Odrážky" title="Odrážky" aria-pressed={st.bullet} onClick={() => editor.chain().focus().toggleBulletList().run()} className={tbtn(st.bullet)}><List size={16} /></button>
                    <button type="button" aria-label="Číslování" title="Číslování" aria-pressed={st.ordered} onClick={() => editor.chain().focus().toggleOrderedList().run()} className={tbtn(st.ordered)}><ListOrdered size={16} /></button>
                    {st.ordered && <select value={curListFmt} onChange={(e) => listFormat(e.target.value)} aria-label="Druh číslování" className={`${inputCls} !w-44 !py-1 text-sm`}>{LIST_FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select>}
                    <button type="button" aria-label="Zmenšit odsazení" title="Zmenšit odsazení (u seznamu o úroveň výš)" onClick={() => indent(-1)} className={tbtn(false)}><IndentDecrease size={16} /></button>
                    <button type="button" aria-label="Zvětšit odsazení" title="Zvětšit odsazení (u seznamu o úroveň níž)" onClick={() => indent(1)} className={tbtn(false)}><IndentIncrease size={16} /></button>
                    <span className="mx-1 h-5 w-px bg-slate-200" />
                    <button type="button" aria-label="Vložit tabulku" title="Vložit tabulku 3 × 3" onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} className={tbtn(st.table)}><Table2 size={16} /></button>
                    <button type="button" aria-label="Vložit novou stranu" title="Nová strana" onClick={() => editor.chain().focus().insertContent({ type: 'pageBreak' }).run()} className={tbtn(false)}><SeparatorHorizontal size={16} /></button>
                    <button type="button" aria-label="Zpět" disabled={!st.canUndo} onClick={() => editor.chain().focus().undo().run()} className={tbtn(false)}><Undo2 size={16} /></button>
                    <button type="button" aria-label="Znovu" disabled={!st.canRedo} onClick={() => editor.chain().focus().redo().run()} className={tbtn(false)}><Redo2 size={16} /></button>
                    <span className="mx-1 h-5 w-px bg-slate-200" />
                    {st.field
                        ? <button type="button" onClick={editSelectedField} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-amber-100 px-2.5 text-sm font-semibold text-amber-950 hover:bg-amber-200 cursor-pointer"><Tag size={15} /> Upravit políčko</button>
                        : <button type="button" onClick={() => openFieldDialog()} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-indigo-800 px-2.5 text-sm font-semibold text-white hover:bg-indigo-900 cursor-pointer" title="Vybraný text změní na políčko k doplnění, bez výběru vloží políčko na místo kurzoru"><Tag size={15} /> Udělat z toho políčko</button>}
                </div>
                {st.table && (
                    <div className="flex flex-wrap items-center gap-1 border-t border-slate-100 pt-1 text-xs">
                        <span className="px-1 font-semibold text-slate-500">Tabulka:</span>
                        <button type="button" onClick={() => editor.chain().focus().addRowAfter().run()} className={ghostBtn}>+ řádek</button>
                        <button type="button" onClick={() => editor.chain().focus().addColumnAfter().run()} className={ghostBtn}>+ sloupec</button>
                        <button type="button" onClick={() => editor.chain().focus().deleteRow().run()} className={ghostBtn}>− řádek</button>
                        <button type="button" onClick={() => editor.chain().focus().deleteColumn().run()} className={ghostBtn}>− sloupec</button>
                        <button type="button" onClick={() => editor.chain().focus().mergeOrSplit().run()} className={ghostBtn}>Sloučit / rozdělit buňky</button>
                        <button type="button" onClick={() => editor.chain().focus().updateAttributes('table', { borders: editor.getAttributes('table').borders === false }).run()} className={ghostBtn}>Ohraničení zap./vyp.</button>
                        <button type="button" onClick={() => editor.chain().focus().deleteTable().run()} className={`${ghostBtn} text-rose-800`}><Trash2 size={12} /> Smazat tabulku</button>
                    </div>
                )}
            </div>

            <div className="grid gap-4 xl:grid-cols-[1fr_17rem]">
                <div className="overflow-x-auto rounded-xl bg-slate-100 p-3 sm:p-5">
                    <div className="rt-sheet" style={sheetStyle}><EditorContent editor={editor} /></div>
                </div>
                <aside className="space-y-3 text-xs">
                    <section className="rounded-xl border border-slate-200 bg-white p-3">
                        <p className="font-bold uppercase tracking-wide text-slate-500">Písmo celého dokumentu</p>
                        <div className="mt-2 grid grid-cols-[1fr_5rem] gap-1.5">
                            <select value={defaults.fontFamily} onChange={(e) => setDefaults({ ...defaults, fontFamily: e.target.value })} aria-label="Výchozí písmo" className={`${inputCls} !py-1 text-sm`}>{fontOptions.map((f) => <option key={f} value={f}>{f}</option>)}</select>
                            <select value={String(defaults.fontSize)} onChange={(e) => setDefaults({ ...defaults, fontSize: Number(e.target.value) })} aria-label="Výchozí velikost" className={`${inputCls} !py-1 text-sm`}>{Array.from(new Set([...FONT_SIZES, defaults.fontSize])).sort((a, b) => a - b).map((s) => <option key={s} value={s}>{s} b.</option>)}</select>
                        </div>
                        <label className="mt-2 flex items-center justify-between gap-2 text-slate-600">Řádkování
                            <select value={String(defaults.lineHeight)} onChange={(e) => setDefaults({ ...defaults, lineHeight: Number(e.target.value) })} className={`${inputCls} !w-24 !py-1 text-sm`}>{Array.from(new Set([1, 1.15, 1.5, 2, defaults.lineHeight])).sort().map((s) => <option key={s} value={s}>{s}×</option>)}</select>
                        </label>
                        <p className="mt-2 text-slate-500">Text bez vlastního písma se řídí tímto nastavením. Vybraný text změníte lištou nahoře.</p>
                    </section>
                    <section className="rounded-xl border border-slate-200 bg-white p-3">
                        <p className="font-bold uppercase tracking-wide text-slate-500">Vložit údaj ze spisu</p>
                        <p className="mt-1 text-slate-500">Vloží se na místo kurzoru a při vyplňování se doplní samo.</p>
                        {GROUPS.map((g) => (
                            <div key={g} className="mt-2"><p className="font-semibold text-slate-600">{g}</p><div className="mt-1 flex flex-wrap gap-1">{AUTO_FIELDS.filter((f) => f.group === g).map((f) => <button key={f.key} type="button" onClick={() => editor.chain().focus().insertContent({ type: 'field', attrs: { key: f.key, label: f.label, type: 'text' } }).run()} title={f.label} className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-900 hover:bg-indigo-100 cursor-pointer">{f.label}</button>)}</div></div>
                        ))}
                    </section>
                    {sugs.length > 0 && (
                        <section className="rounded-xl border border-sky-200 bg-sky-50 p-3" aria-label="Návrhy míst k doplnění">
                            <p className="font-bold uppercase tracking-wide text-sky-900">Návrhy z textu ({sugs.length})</p>
                            <p className="mt-1 text-sky-900/80">Místa, která vypadají jako prázdné políčko. Klepnutím je změníte na políčko.</p>
                            <ul className="mt-2 max-h-64 space-y-1 overflow-auto">
                                {sugs.map((s) => <li key={`${s.from}-${s.to}`}><button type="button" onClick={() => openFieldDialog({ from: s.from, to: s.to }, s.label)} className="w-full rounded-md bg-white px-2 py-1.5 text-left text-slate-700 hover:bg-sky-100 cursor-pointer"><span className="block truncate text-[11px] text-slate-500">…{s.ctx}…</span><span className="font-semibold text-sky-900">{s.text.length > 24 ? `${s.text.slice(0, 24)}…` : s.text}</span></button></li>)}
                            </ul>
                        </section>
                    )}
                    <section className="rounded-xl bg-slate-50 p-3 text-slate-600">
                        <p className="font-semibold text-slate-700">Políčka ve vzoru: {fields.auto.length + fields.custom.length}</p>
                        {fields.auto.length > 0 && <p className="mt-1">Ze spisu: {fields.auto.map((f) => f.label).join(', ')}.</p>}
                        {fields.custom.length > 0 && <p className="mt-1">Doplníte ručně: {fields.custom.map((f) => f.label).join(', ')}.</p>}
                    </section>
                </aside>
            </div>

            {fieldInit && <FieldDialog init={fieldInit} sameCount={sameCount(fieldInit.text)} onCancel={() => setFieldInit(null)} onSubmit={applyField} />}
        </div>
    );
}

function FieldDialog({ init, sameCount, onCancel, onSubmit }: { init: FieldInit; sameCount: number; onCancel: () => void; onSubmit: (r: { key: string; label: string; type: FieldType; replaceSame: boolean }) => void }) {
    const [mode, setMode] = useState<'auto' | 'custom'>(init.auto ? 'auto' : 'custom');
    const [autoKey, setAutoKey] = useState(init.auto && init.key ? init.key : 'klient.jmeno');
    const [label, setLabel] = useState(init.label);
    const [type, setType] = useState<FieldType>(init.type);
    const [same, setSame] = useState(false);
    const ref = useRef<HTMLInputElement>(null);
    useEffect(() => { ref.current?.focus(); }, []);
    const valid = mode === 'auto' || label.trim().length > 0;
    function submit(e: React.FormEvent) {
        e.preventDefault(); if (!valid) return;
        if (mode === 'auto') { const f = AUTO_FIELDS.find((x) => x.key === autoKey)!; onSubmit({ key: f.key, label: f.label, type: 'text', replaceSame: same }); }
        else onSubmit({ key: init.edit && init.key && !init.auto ? init.key : keyFromLabel(label), label: label.trim().slice(0, 60), type, replaceSame: same });
    }
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label="Políčko k doplnění" onKeyDown={(e) => { if (e.key === 'Escape') onCancel(); }}>
            <form onSubmit={submit} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-xl">
                <h3 className="text-base font-bold text-slate-900">{init.edit ? 'Upravit políčko' : 'Políčko k doplnění'}</h3>
                {init.text && <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">Nahradí text: <strong className="break-all">{init.text.length > 80 ? `${init.text.slice(0, 80)}…` : init.text}</strong></p>}
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 text-sm font-semibold" role="tablist">
                    <button type="button" role="tab" aria-selected={mode === 'custom'} onClick={() => setMode('custom')} className={`rounded-md px-2 py-1.5 cursor-pointer ${mode === 'custom' ? 'bg-white shadow-sm' : 'text-slate-600'}`}>Doplním ručně</button>
                    <button type="button" role="tab" aria-selected={mode === 'auto'} onClick={() => setMode('auto')} className={`rounded-md px-2 py-1.5 cursor-pointer ${mode === 'auto' ? 'bg-white shadow-sm' : 'text-slate-600'}`}>Údaj ze spisu</button>
                </div>
                {mode === 'custom' ? (
                    <>
                        <label className="block text-xs font-semibold text-slate-600">Název políčka
                            <input ref={ref} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder="např. Výše dluhu" className={`${inputCls} mt-1 font-normal`} />
                        </label>
                        <label className="block text-xs font-semibold text-slate-600">Druh
                            <select value={type} onChange={(e) => setType(e.target.value as FieldType)} className={`${inputCls} mt-1 font-normal`}>{FIELD_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label} – {t.hint}</option>)}</select>
                        </label>
                    </>
                ) : (
                    <label className="block text-xs font-semibold text-slate-600">Který údaj
                        <select value={autoKey} onChange={(e) => setAutoKey(e.target.value)} className={`${inputCls} mt-1 font-normal`}>{GROUPS.map((g) => <optgroup key={g} label={g}>{AUTO_FIELDS.filter((f) => f.group === g).map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</optgroup>)}</select>
                    </label>
                )}
                {!init.edit && sameCount > 1 && <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" checked={same} onChange={(e) => setSame(e.target.checked)} className="mt-0.5 h-4 w-4 accent-indigo-800" /> Nahradit i stejný text jinde v dokumentu ({sameCount - 1}×)</label>}
                {init.edit && <p className="text-xs text-slate-500">Změna se projeví u všech výskytů tohoto políčka v dokumentu.</p>}
                <div className="flex gap-2">
                    <button type="submit" disabled={!valid} className="inline-flex items-center rounded-lg bg-indigo-800 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-900 disabled:opacity-50 cursor-pointer">{init.edit ? 'Uložit' : 'Vytvořit políčko'}</button>
                    <button type="button" onClick={onCancel} className={ghostBtn}>Zrušit</button>
                </div>
            </form>
        </div>
    );
}

export type { Editor };
