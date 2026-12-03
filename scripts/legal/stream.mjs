// Streamové čtení obřích JSON souborů z e-Sbírky: { "položky": [ {...}, {...} ] }. Každou položku vrátí jako objekt, bez načtení celého souboru do paměti.
import fs from 'node:fs';
import zlib from 'node:zlib';

export async function* readItems(file) {
    const input = fs.createReadStream(file).pipe(zlib.createGunzip());
    input.setEncoding('utf8');
    let depth = 0, inStr = false, esc = false, buf = '', collecting = false;
    for await (const chunk of input) {
        let start = collecting ? 0 : -1;
        for (let i = 0; i < chunk.length; i++) {
            const c = chunk.charCodeAt(i);
            if (inStr) { if (esc) esc = false; else if (c === 92) esc = true; else if (c === 34) inStr = false; continue; }
            if (c === 34) { inStr = true; continue; }
            if (c === 123 || c === 91) { depth++; if (c === 123 && depth === 3) { collecting = true; start = i; } }
            else if (c === 125 || c === 93) {
                if (c === 125 && depth === 3 && collecting) {
                    const piece = chunk.slice(start, i + 1);
                    const text = buf + piece; buf = ''; collecting = false; start = -1;
                    yield JSON.parse(text);
                }
                depth--;
            }
        }
        if (collecting) { buf += chunk.slice(start < 0 ? 0 : start); }
    }
}
