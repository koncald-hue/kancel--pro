import { describe, expect, it } from 'vitest';
import { headlineParts, parseCitation, pickAct, type Act } from './legalDb';

const acts: Act[] = [
    { eli: '/eli/cz/sb/2012/89', citation: '89/2012 Sb.', title: 'Občanský zákoník', short_name: 'občanský zákoník', effective_from: null },
    { eli: '/eli/cz/sb/1963/99', citation: '99/1963 Sb.', title: 'Občanský soudní řád', short_name: 'občanský soudní řád', effective_from: null },
    { eli: '/eli/cz/sb/2006/262', citation: '262/2006 Sb.', title: 'Zákoník práce', short_name: 'zákoník práce', effective_from: null },
];

describe('právní databáze', () => {
    it('rozpozná citaci paragrafu', () => {
        expect(parseCitation('§ 2079 oz')).toEqual({ section: '§ 2079', actHint: 'oz' });
        expect(parseCitation('§2910')).toEqual({ section: '§ 2910', actHint: '' });
        expect(parseCitation('promlčení')).toBeNull();
    });
    it('najde předpis podle zkratky i názvu', () => {
        expect(pickAct(acts, 'oz')?.citation).toBe('89/2012 Sb.');
        expect(pickAct(acts, 'zákoník práce')?.citation).toBe('262/2006 Sb.');
        expect(pickAct(acts, '99/1963')?.citation).toBe('99/1963 Sb.');
        expect(pickAct(acts, '')).toBeNull();
    });
    it('zvýraznění nikdy nevrací HTML', () => {
        const parts = headlineParts('Škůdce <b>nahradí</b> <script>x</script> újmu');
        expect(parts.some((p) => p.hit && p.text === 'nahradí')).toBe(true);
        expect(parts.every((p) => !p.text.includes('<'))).toBe(true);
    });
});
