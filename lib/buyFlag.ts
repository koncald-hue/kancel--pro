// Příznak „chci rovnou koupit“ z ceníku: po registraci se v kanceláři nabídne nejdřív koupě, ne zkušební doba
export const BUY_FLAG = 'kancelar-koupit';

export function markWantsBuy() {
    try { localStorage.setItem(BUY_FLAG, '1'); } catch { /* nic */ }
}
