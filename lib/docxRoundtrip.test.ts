import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { importDocx } from './docxImport';
import { buildDocxFromDoc } from './docxRich';
import { fieldsInDoc, fillDoc, formatValue, keyFromLabel, legacyToDoc, suggestInText, docToLegacyBody, nodeText, type PMNode } from './richDoc';

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const STYLES = `<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:jc w:val="center"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b/><w:sz w:val="32"/></w:rPr></w:style>
<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single"/><w:left w:val="single"/></w:tblBorders></w:tblPr></w:style></w:styles>`;
const NUMBERING = `<w:numbering ${NS}>
<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2."/></w:lvl></w:abstractNum>
<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/></w:lvl></w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`;
const item = (id: number, lvl: number, t: string) => `<w:p><w:pPr><w:numPr><w:ilvl w:val="${lvl}"/><w:numId w:val="${id}"/></w:numPr></w:pPr><w:r><w:t>${t}</w:t></w:r></w:p>`;
const BODY = `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Smlouva o dílo</w:t></w:r></w:p>
<w:p><w:pPr><w:jc w:val="both"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="26"/></w:rPr><w:t xml:space="preserve">Zhotovitel: </w:t></w:r><w:r><w:rPr><w:b/><w:i/></w:rPr><w:t>________</w:t></w:r><w:r><w:t xml:space="preserve"> a [JMÉNO] a {{klient.jmeno}}</w:t></w:r></w:p>
${item(1, 0, 'První bod')}${item(1, 1, 'Pododstavec')}${item(1, 0, 'Druhý bod')}${item(2, 0, 'Odrážka')}
<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/></w:tblPr><w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="6000"/></w:tblGrid>
<w:tr><w:trPr><w:tblHeader/></w:trPr><w:tc><w:p><w:r><w:t>Položka</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Cena</w:t></w:r></w:p></w:tc></w:tr>
<w:tr><w:tc><w:p><w:r><w:t>Dílo</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>1 000 Kč</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
<w:p><w:r><w:t>Konec</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="1100" w:bottom="1000" w:left="1200"/></w:sectPr>`;

export async function sampleDocx(): Promise<ArrayBuffer> {
    const z = new JSZip();
    z.file('word/document.xml', `<w:document ${NS}><w:body>${BODY}</w:body></w:document>`);
    z.file('word/styles.xml', STYLES); z.file('word/numbering.xml', NUMBERING);
    return z.generateAsync({ type: 'arraybuffer' });
}

const find = (n: PMNode, type: string, out: PMNode[] = []): PMNode[] => { if (n.type === type) out.push(n); n.content?.forEach((c) => find(c, type, out)); return out; };

describe('import .docx', () => {
    it('zachová nadpis, písmo, seznamy, tabulku a stránku', async () => {
        const { doc } = await importDocx(await sampleDocx());
        expect(doc.defaults.fontFamily).toBe('Calibri');
        expect(doc.defaults.fontSize).toBe(11);
        expect(doc.defaults.page.left).toBe(1200);
        const [h] = find(doc.doc, 'heading');
        expect(h.attrs).toMatchObject({ level: 1, textAlign: 'center' });
        const hm = h.content![0].marks!;
        expect(hm).toContainEqual({ type: 'bold' });
        expect(hm.find((m) => m.type === 'textStyle')!.attrs).toMatchObject({ fontFamily: 'Arial', fontSize: '16pt' });
        const p = doc.doc.content![1];
        expect(p.attrs?.textAlign).toBe('justify');
        expect(p.content![0].marks![0].attrs).toMatchObject({ fontFamily: 'Georgia', fontSize: '13pt' });
        const ol = find(doc.doc, 'orderedList');
        expect(ol).toHaveLength(2); // druhý je vnořený
        expect(ol[1].attrs).toMatchObject({ fmt: 'decimal', legal: true, suffix: '.' });
        expect(find(doc.doc, 'bulletList')).toHaveLength(1);
        const t = find(doc.doc, 'table')[0];
        expect(t.attrs?.borders).toBe(true);
        expect(t.content![0].content![0].type).toBe('tableHeader');
        expect(t.content![0].content![1].attrs?.colwidth).toEqual([400]);
        // {{klient.jmeno}} je políčko
        expect(fieldsInDoc(doc).auto.map((f) => f.key)).toEqual(['klient.jmeno']);
    });

    it('exportovaný dokument se dá znovu načíst a drží formát', async () => {
        const { doc } = await importDocx(await sampleDocx());
        const blob = await buildDocxFromDoc(doc);
        const again = await importDocx(await new Promise<ArrayBuffer>((res) => { const r = new FileReader(); r.onload = () => res(r.result as ArrayBuffer); r.readAsArrayBuffer(blob); }));
        expect(find(again.doc.doc, 'table')).toHaveLength(1);
        expect(find(again.doc.doc, 'orderedList')).toHaveLength(2);
        const [h] = find(again.doc.doc, 'heading');
        expect(h.content![0].marks!.find((m) => m.type === 'textStyle')!.attrs).toMatchObject({ fontFamily: 'Arial', fontSize: '16pt' });
        expect(again.doc.defaults.fontFamily).toBe('Calibri');
        expect(nodeText(again.doc.doc)).toContain('Smlouva o dílo');
    });

    it('všechny části exportu jsou platné XML a nevyplněné políčko je zvýrazněné', async () => {
        const { doc } = await importDocx(await sampleDocx());
        const blob = await buildDocxFromDoc(doc, fillDoc(doc, {}, {}));
        const zip = await JSZip.loadAsync(await new Promise<ArrayBuffer>((res) => { const r = new FileReader(); r.onload = () => res(r.result as ArrayBuffer); r.readAsArrayBuffer(blob); }));
        for (const name of Object.keys(zip.files).filter((n) => /\.(xml|rels)$/.test(n))) {
            const xml = await zip.file(name)!.async('string');
            expect(new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagName('parsererror'), name).toHaveLength(0);
        }
        const body = await zip.file('word/document.xml')!.async('string');
        expect(body).toContain('<w:highlight w:val="yellow"/>');
        expect(body).toContain('[Jméno klienta]');
        expect(await zip.file('word/numbering.xml')!.async('string')).toContain('w:numFmt w:val="bullet"');
    });

    it('odmítne soubor, který není docx', async () => {
        await expect(importDocx(new TextEncoder().encode('ahoj').buffer as ArrayBuffer)).rejects.toThrow(/není platný/);
    });
});

describe('políčka', () => {
    it('vyplní hodnoty a nevyplněné ponechá', async () => {
        const { doc } = await importDocx(await sampleDocx());
        const filled = fillDoc(doc, { 'klient.jmeno': 'Jan Novák' }, {});
        expect(nodeText(filled)).toContain('Jan Novák');
        const empty = fillDoc(doc, {}, {});
        expect(nodeText(empty)).toContain('{{klient.jmeno}}');
    });
    it('formátuje druhy políček', () => {
        expect(formatValue('date', '2026-03-05')).toBe('5. 3. 2026');
        expect(formatValue('amount', '12345,5')).toBe('12 345,5 Kč');
        expect(formatValue('birthno', '9001011234')).toBe('900101/1234');
        expect(keyFromLabel('Výše dluhu (Kč)')).toBe('vyse_dluhu_kc');
    });
    it('navrhne místa k doplnění', () => {
        const s = suggestInText('Jméno: ______ a [DATUM NAROZENÍ] a ........ a {{x}}');
        expect(s.map((x) => x.kind)).toEqual(['podtrzitka', 'zavorky', 'tecky', 'slozene']);
        expect(s[1].label).toBe('Datum narození');
    });
});

describe('starší textový vzor', () => {
    it('převede na dokument a zpět na text s poli', () => {
        const rd = legacyToDoc('# Název\n\n1. Bod pro {{klient.jmeno}} a {{castka}}\n- odrážka\n| a | b |\n| c | d |');
        expect(fieldsInDoc(rd).custom.map((f) => f.key)).toEqual(['castka']);
        const back = docToLegacyBody(rd);
        expect(back).toContain('{{klient.jmeno}}');
        expect(back).toContain('- odrážka');
        expect(back).toContain('| a | b |');
    });
});
