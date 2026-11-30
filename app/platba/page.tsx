import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { connection } from 'next/server';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import { comgateConfig, getStatus } from '@/lib/comgate';
import { LogoSvg } from '@/lib/logo';

export const metadata: Metadata = { title: 'Výsledek platby | Kancelář Pro', robots: { index: false, follow: false } };

// Sem platební brána Comgate vrací zákazníka po platbě (návratová URL: /platba?id=${id}&refId=${refId}).
// Stav se jen zobrazí; o aktivaci předplatného rozhoduje oznámení na pozadí (/api/payments/comgate/notify).
type SP = Promise<Record<string, string | string[] | undefined>>;

export default function PaymentResultPage({ searchParams }: { searchParams: SP }) {
    // Suspense: stav platby se zjišťuje až při načtení stránky (cacheComponents)
    return <Suspense fallback={<p className="p-16 text-center text-sm text-slate-500" role="status">Ověřuji platbu…</p>}><Result searchParams={searchParams} /></Suspense>;
}

async function Result({ searchParams }: { searchParams: SP }) {
    await connection();
    const sp = await searchParams;
    const id = typeof sp.id === 'string' && /^[A-Za-z0-9-]{4,40}$/.test(sp.id) ? sp.id : null;
    const cfg = comgateConfig();
    const st = id && cfg ? await getStatus(cfg, id) : null;
    const status = st?.status ?? 'UNKNOWN';

    const view =
        status === 'PAID'
            ? { icon: <CheckCircle2 size={44} className="text-emerald-600" aria-hidden="true" />, title: 'Děkujeme, platba proběhla', text: 'Předplatné je aktivní a kancelář se vám otevře. Fakturu vám posíláme e-mailem.', cta: 'Otevřít Kancelář' }
            : status === 'CANCELLED'
              ? { icon: <XCircle size={44} className="text-rose-600" aria-hidden="true" />, title: 'Platba neproběhla', text: 'Platba byla zrušena nebo zamítnuta, nic jsme vám nestrhli. Můžete ji zkusit znovu.', cta: 'Zkusit zaplatit znovu' }
              : { icon: <Clock size={44} className="text-amber-600" aria-hidden="true" />, title: 'Platbu zpracováváme', text: 'U převodu z banky může připsání trvat od několika minut do druhého pracovního dne. Jakmile platba dorazí, předplatné se aktivuje a přijde vám e-mail. Tuto stránku můžete zavřít.', cta: 'Do Kanceláře' };

    return (
        <main className="mx-auto max-w-xl px-4 py-16 text-center sm:px-6">
            <Link href="/" className="inline-flex items-center gap-2.5 font-bold text-slate-900"><LogoSvg size={32} radius={8} /> Kancelář Pro</Link>
            <div className="mt-10 flex justify-center">{view.icon}</div>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">{view.title}</h1>
            <p className="mt-3 leading-relaxed text-slate-700">{view.text}</p>
            {st?.test && <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-amber-700">Testovací platba</p>}
            <div className="mt-8 flex flex-wrap justify-center gap-3">
                <Link href="/kancelar" className="rounded-xl bg-indigo-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800">{view.cta}</Link>
                <Link href="/kancelar/nastaveni#predplatne" className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:border-indigo-400">Předplatné a faktury</Link>
            </div>
            <p className="mt-8 text-xs text-slate-500">Platby zajišťuje Comgate, a.s. Dotazy k platbě: podpora@comgate.cz, +420 228 224 267.</p>
        </main>
    );
}
