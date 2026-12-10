'use client';

import MfaCard from './MfaCard';

// Povinné nastavení dvoufázového přihlášení: zobrazí se místo pracovního prostoru, dokud účet nemá druhý faktor
export default function MfaRequired({ email, onDone, onLogout }: { email: string; onDone: () => void; onLogout: () => void }) {
    return (
        <div className="mx-auto max-w-lg px-4 py-12">
            <h1 className="text-2xl font-bold text-slate-900">Ještě jeden krok: zabezpečte svůj účet</h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">Ve spisech jsou důvěrné údaje vašich klientů, proto je dvoufázové přihlášení povinné. Zabere to asi minutu: do telefonu si nainstalujte ověřovací aplikaci (Google Authenticator, Microsoft Authenticator a podobně) a naskenujte QR kód.</p>
            <div className="mt-5"><MfaCard onEnabled={onDone} /></div>
            <p className="mt-4 text-xs text-slate-500">Přihlášen jako {email}. <button type="button" onClick={onLogout} className="cursor-pointer font-semibold underline">Odhlásit se</button></p>
        </div>
    );
}
