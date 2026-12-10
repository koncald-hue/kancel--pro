import { describe, expect, it } from 'vitest';
import { shieldFromRows } from './serverAiShield';

describe('shieldFromRows', () => {
    it('z klientů a kontaktů kanceláře zakryje jméno, adresu, IČO i datum narození', () => {
        const s = shieldFromRows([{ name: 'Marie Černá', address: 'Lipová 7, 301 00 Plzeň', ico: '12345678', birth: '1980-03-05' }, { client_name: 'Tomáš Bílý' }]);
        const out = s.hide('Marie Černá (nar. 5. 3. 1980), Lipová 7, 301 00 Plzeň, podnikatelka s IČ 12345678, a Tomáši Bílému.');
        expect(out).not.toMatch(/Černá|Lipová|12345678|1980|Bíl/);
        expect(s.restore(out)).toContain('Marie Černá');
    });
});
