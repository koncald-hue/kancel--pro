// Logo kanceláře: v prohlížeči se zmenší (poměr stran zůstane, průhlednost se zachová) a uloží jako malý obrázek.
export const LOGO_MAX_CHARS = 60_000;
export const LOGO_EVENT = 'firm-logo-changed';
const MAX_FILE = 8 * 1024 * 1024;

async function loadImage(file: File): Promise<HTMLImageElement> {
    const url = URL.createObjectURL(file);
    try {
        return await new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('Soubor se nepodařilo načíst jako obrázek.')); img.src = url; });
    } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}

function render(img: HTMLImageElement, maxW: number, maxH: number, mime: 'image/png' | 'image/jpeg', quality = 0.85): string {
    const scale = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Prohlížeč neumí zpracovat obrázek.');
    if (mime === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL(mime, quality);
}

export async function prepareLogo(file: File): Promise<string> {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Použijte obrázek JPG, PNG nebo WebP.');
    if (file.size > MAX_FILE) throw new Error('Obrázek je větší než 8 MB.');
    const img = await loadImage(file);
    if (img.naturalWidth < 24 || img.naturalHeight < 24) throw new Error('Obrázek je příliš malý.');
    // Nejdřív PNG (zachová průhlednost), když je velké, menší PNG a nakonec JPEG na bílém pozadí
    for (const [w, h] of [[360, 140], [240, 96], [160, 64]] as const) {
        const png = render(img, w, h, 'image/png');
        if (png.length <= LOGO_MAX_CHARS) return png;
    }
    for (const q of [0.8, 0.6]) {
        const jpg = render(img, 240, 96, 'image/jpeg', q);
        if (jpg.length <= LOGO_MAX_CHARS) return jpg;
    }
    throw new Error('Logo je příliš složité, zkuste jednodušší obrázek.');
}

export const isLogoData = (v: unknown): v is string => typeof v === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v);
