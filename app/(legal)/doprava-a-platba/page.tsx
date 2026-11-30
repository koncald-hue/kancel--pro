import type { Metadata } from 'next';
import Link from 'next/link';
import { Fill, LegalPage } from '@/app/components/legal/Legal';
import { TRIAL_DAYS } from '@/lib/company';

export const metadata: Metadata = {
    title: 'Doprava a platba | Kancelář Pro',
    description: 'Jak zaplatit předplatné Kanceláře Pro: online kartou, Google Pay, Apple Pay nebo platebním tlačítkem banky přes platební bránu Comgate. Přístup se zpřístupní ihned po zaplacení.',
    alternates: { canonical: '/doprava-a-platba' },
};

const H2 = 'text-lg font-bold text-slate-900';
const A = 'font-semibold text-indigo-800 underline hover:text-indigo-950';

// Údaje o platební bráně požaduje poskytovatel brány (Comgate a.s.) na stránce s informacemi o dopravě a platbě
export default function Page() {
    return (
        <LegalPage title="Doprava a platba" intro="Jak zaplatíte předplatné Kanceláře Pro a jak se vám zpřístupní.">
            <section className="space-y-3">
                <h2 className={H2}>Doprava (dodání)</h2>
                <p>Kancelář Pro je <strong>webová aplikace poskytovaná online</strong>. Nic fyzicky neposíláme, a proto <strong>neplatíte žádné poštovné</strong>.</p>
                <p>Předplatné se zpřístupní ve vašem účtu ihned po připsání platby, u platby kartou zpravidla během několika vteřin. Potvrzení a fakturu vám pošleme e-mailem.</p>
                <p>Kancelář si můžete nejdřív {TRIAL_DAYS} dní zdarma vyzkoušet, nebo si předplatné koupit hned, bez zkušební doby. Po skončení zkušební doby se kancelář otevře až po zaplacení předplatného; vaše data zůstávají uložená.</p>
            </section>

            <section className="space-y-3">
                <h2 className={H2}>Platba</h2>
                <p>
                    Online platby pro nás zajišťuje <a href="https://www.comgate.eu/cs/platebni-brana" target="_blank" rel="noopener" className={A}>platební brána Comgate</a>.
                    Poskytovatel služby, společnost Comgate, a.s., je licencovaná platební instituce působící pod dohledem České národní banky.
                    Platby probíhající skrze platební bránu jsou plně zabezpečeny a veškeré informace jsou šifrovány. Údaje o vaší kartě ani o vašem bankovním účtu nezískáváme ani neukládáme.
                    Další informace a kontakty najdete na <a href="https://www.comgate.eu" target="_blank" rel="noopener" className={A}>www.comgate.eu</a>.
                </p>

                <h3 className="pt-2 font-semibold text-slate-900">Platba kartou, Google Pay a Apple Pay</h3>
                <p>
                    Platit můžete kartami <strong>Visa</strong> a <strong>Mastercard</strong>, případně přes <strong>Google Pay</strong> nebo <strong>Apple Pay</strong>. Po výběru tarifu a kliknutí na „Zaplatit“ vás přesměrujeme na zabezpečenou stránku platební brány Comgate.
                    Tam zadáte číslo karty, datum platnosti a bezpečnostní kód (CVC/CVV) a platbu podle pokynů vaší banky potvrdíte, obvykle v mobilní aplikaci banky nebo kódem z SMS (ověření 3-D Secure).
                    Po úspěšné platbě se automaticky vrátíte zpět do Kanceláře. <a href="https://help.comgate.eu/v1/docs/cs/platby-kartou" target="_blank" rel="noopener" className={A}>Jak funguje platba kartou</a>
                </p>

                <h3 className="pt-2 font-semibold text-slate-900">Platební tlačítko banky (rychlý bankovní převod)</h3>
                <p>
                    V platební bráně vyberete svou banku a brána vás přesměruje do jejího internetového bankovnictví, kde je platební příkaz <strong>předvyplněný</strong> (částka, účet i variabilní symbol).
                    Stačí se přihlásit a platbu potvrdit. Jakmile platba dorazí, předplatné se zpřístupní a pošleme vám e-mail. <a href="https://help.comgate.eu/docs/bankovni-prevody" target="_blank" rel="noopener" className={A}>Jak funguje platba převodem</a>
                </p>

                <h3 className="pt-2 font-semibold text-slate-900">Automatické obnovování</h3>
                <p>Při platbě kartou můžete zapnout automatické obnovování. Cena dalšího období se pak strhne z karty použité při první platbě, 3 dny předem vám pošleme upozornění. Obnovování můžete kdykoli zrušit v Nastavení. Podrobnosti jsou v <Link href="/obchodni-podminky" className={A}>obchodních podmínkách</Link>.</p>
            </section>

            <section className="space-y-3">
                <h2 className={H2}>Kontakt na poskytovatele platební brány</h2>
                <p>Reklamace nebo dotazy ke zpracování platby můžete směřovat přímo na provozovatele platební brány:</p>
                <address className="rounded-xl border border-slate-200 bg-slate-50 p-5 not-italic leading-relaxed">
                    <strong>Comgate, a.s.</strong><br />
                    Gočárova třída 1754 / 48b<br />
                    Hradec Králové<br />
                    E-mail: <a href="mailto:podpora@comgate.cz" className={A}>podpora@comgate.cz</a><br />
                    Tel: <a href="tel:+420228224267" className={A}>+420 228 224 267</a>
                </address>
                <p>S dotazy k předplatnému nebo k fakturám se obracejte na nás: <strong><Fill k="email" label="e-mail" /></strong>.</p>
            </section>
        </LegalPage>
    );
}
