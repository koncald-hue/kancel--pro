import { describe, expect, it } from 'vitest';
import { parseAiDeadlines, parseEprClaims, parseMeeting } from './aiTasks';

describe('parseAiDeadlines', () => {
    const doc = 'Poučení: Proti tomuto usnesení lze podat odvolání do 15 dnů ode dne doručení\npísemného vyhotovení ke Krajskému soudu.';
    it('přijme lhůtu jen s citátem, který v dokumentu je', () => {
        const r = parseAiDeadlines(JSON.stringify({ lhuty: [
            { nazev: 'Odvolání', pocet: 15, jednotka: 'den', od: 'doruceni', citat: 'lze podat odvolání do 15 dnů ode dne doručení písemného vyhotovení' },
            { nazev: 'Vymyšlená', pocet: 30, jednotka: 'den', od: 'doruceni', citat: 'zaplatit do 30 dnů od právní moci tohoto rozhodnutí' },
        ] }), doc, 'usneseni.pdf');
        expect(r.accepted).toHaveLength(1);
        expect(r.accepted[0]).toMatchObject({ n: 15, unit: 'den', trigger: 'doruceni', confidence: 'stredni' });
        expect(r.rejected).toBe(1);
    });
    it('nesmyslnou odpověď zahodí', () => {
        expect(parseAiDeadlines('nevím', doc, 'x').accepted).toEqual([]);
        expect(parseAiDeadlines(JSON.stringify({ lhuty: [{ nazev: 'X', pocet: -1, jednotka: 'den', citat: 'lze podat odvolání do 15 dnů ode dne doručení' }] }), doc, 'x').accepted).toEqual([]);
    });
});

describe('parseMeeting', () => {
    it('vrátí zápis a úkoly, neplatný termín zahodí', () => {
        const m = parseMeeting(JSON.stringify({ nadpis: 'Porada', zapis: '- klient doloží smlouvu', ukoly: [{ nazev: 'Vyžádat smlouvu', termin: '2026-12-20' }, { nazev: 'Zavolat', termin: 'zítra' }] }));
        expect(m?.tasks).toEqual([{ title: 'Vyžádat smlouvu', due: '2026-12-20' }, { title: 'Zavolat', due: null }]);
        expect(parseMeeting('{}')).toBeNull();
    });
});

describe('parseEprClaims', () => {
    it('převede pohledávky na řádky tabulky', () => {
        const rows = parseEprClaims(JSON.stringify({ pohledavky: [{ dluznik: 'Jan Novák', adresa: 'Dlouhá 1, Praha', ico_rc: '12345678', jistina: '12 500', splatnost: '2026-03-15', faktura: 'FA1', poznamka: 'dílo' }, { dluznik: '', jistina: '' }] }));
        expect(rows).toEqual([['Jan Novák', 'Dlouhá 1, Praha', '12345678', '12500', '15. 3. 2026', 'FA1', 'dílo']]);
    });
});
