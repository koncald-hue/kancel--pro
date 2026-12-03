'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import type { PMNode, RichDoc } from '@/lib/richDoc';
import { richExtensions, genericFor } from './extensions';
import './richTemplate.css';

// Náhled vyplněného dokumentu (jen ke čtení), vzhledem stejný jako v editoru
const noop = () => () => {};
export default function RichView(props: { defaults: RichDoc['defaults']; doc: PMNode }) {
    const client = useSyncExternalStore(noop, () => true, () => false);
    return client ? <ViewInner {...props} /> : null;
}

function ViewInner({ defaults, doc }: { defaults: RichDoc['defaults']; doc: PMNode }) {
    const editor = useEditor({ extensions: richExtensions(), content: doc, editable: false, immediatelyRender: false });
    useEffect(() => { if (editor && JSON.stringify(editor.getJSON()) !== JSON.stringify(doc)) editor.commands.setContent(doc); }, [editor, doc]);
    const px = (v: number) => Math.round((v / 20) * (96 / 72));
    const p = defaults.page;
    const style = { maxWidth: px(p.w), padding: `${px(p.top)}px ${px(p.right)}px ${px(p.bottom)}px ${px(p.left)}px`, ['--rt-font' as string]: `"${defaults.fontFamily}"`, ['--rt-generic' as string]: genericFor(defaults.fontFamily), ['--rt-size' as string]: `${defaults.fontSize}pt`, ['--rt-line' as string]: String(defaults.lineHeight), ['--rt-after' as string]: `${defaults.spaceAfter / 20}pt` } as React.CSSProperties;
    return <div className="max-h-[40rem] overflow-auto rounded-2xl bg-slate-100 p-3 sm:p-5"><div className="rt-sheet" id="rt-preview" style={style}><EditorContent editor={editor} /></div></div>;
}
