// Opakované platby (automatické obnovování předplatného) zapíná Comgate na vyžádání a jen pro platby kartou.
// Dokud nejsou povolené, předplatné se platí jednorázově na 30 dní. Zapíná se NEXT_PUBLIC_COMGATE_RECURRING=true.
export const RECURRING_ENABLED = process.env.NEXT_PUBLIC_COMGATE_RECURRING === 'true';
