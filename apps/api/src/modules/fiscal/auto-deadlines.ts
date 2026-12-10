import {firstDayOfMonth, lastDayOfMonth, nextBusinessDay, pad} from './calendar.ts';
import {computeCharges, computeYear, isCfeExempt, type Encaissement} from './charges.ts';
import {annualPeriod, type TaxSettings} from './tax-settings.ts';

export type DeadlineKind = 'urssaf' | 'cfe' | 'impot' | 'autre';

export interface AutoDeadline {
    autoKey: string;
    kind: DeadlineKind;
    title: string;
    dueOn: string;
    /** Estimated amount, null when unknown */
    amount: number | null;
    /** Period covered (URSSAF declarations) */
    periodStart?: string;
    periodEnd?: string;
    /** Part of the first URSSAF declaration: its periods are declared and paid together */
    firstDeclaration?: boolean;
    note?: string;
}

/** Last day of the period an URSSAF key covers (`urssaf:2026-03`, `urssaf:2026-Q1`), null for other keys */
export function urssafKeyEnd(key: string): string | null {
    const m = /^urssaf:(\d{4})-(?:(\d{2})|Q([1-4]))$/.exec(key);
    if (!m) return null;
    return lastDayOfMonth(Number(m[1]), m[2] ? Number(m[2]) - 1 : Number(m[3]) * 3 - 1);
}

const MONTHS_FR = [
    'janvier',
    'février',
    'mars',
    'avril',
    'mai',
    'juin',
    'juillet',
    'août',
    'septembre',
    'octobre',
    'novembre',
    'décembre',
];

const EUR = new Intl.NumberFormat('fr-FR', {style: 'currency', currency: 'EUR'});

const eur = (cents: number) => EUR.format(cents / 100);

/** "2026-10-01" → "1er octobre 2026" (used in French deadline titles). */
function frDate(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    return `${d === 1 ? '1er' : d} ${MONTHS_FR[m - 1]} ${y}`;
}

/**
 * End of the period covered by the first URSSAF declaration, which leaves at least 90 days before the first
 * payment: the month of the start and the 3 following ones (monthly), or the quarter of the start and the
 * following one (quarterly). E.g. start on February 1: until May 31 (due June 30) or June 30 (due July 31).
 */
export function firstDeclarationEnd(s: TaxSettings): string {
    const [year, month] = s.activityStart.split('-').map(Number);
    const month0 = month - 1;
    if (annualPeriod(s, year).declarationFrequency === 'monthly') return lastDayOfMonth(year, month0 + 3);
    const quarter = Math.floor(month0 / 3);
    return lastDayOfMonth(year, (quarter + 1) * 3 + 2);
}

export function generateDeadlines(years: number[], items: Encaissement[], s: TaxSettings): AutoDeadline[] {
    const out: AutoDeadline[] = [];
    const startYear = Number(s.activityStart.slice(0, 4));

    const sumBetween = (from: string, to: string) =>
        computeCharges(
            items.filter((p) => p.paidOn >= from && p.paidOn <= to),
            s,
        );

    const firstEnd = firstDeclarationEnd(s);
    const [endYear, endMonth] = firstEnd.split('-').map(Number);
    const firstDue = nextBusinessDay(lastDayOfMonth(endYear, endMonth));

    for (const year of years) {
        if (year < startYear) continue;
        const annual = annualPeriod(s, year);

        // URSSAF declarations (revenue, contributions and VL when enabled)
        const monthly = annual.declarationFrequency === 'monthly';
        const count = monthly ? 12 : 4;
        for (let i = 0; i < count; i++) {
            const periodStart = monthly ? firstDayOfMonth(year, i) : firstDayOfMonth(year, i * 3);
            const periodEnd = monthly ? lastDayOfMonth(year, i) : lastDayOfMonth(year, i * 3 + 2);
            // Before the activity started: nothing to declare
            if (periodEnd < s.activityStart) continue;
            // Periods of the first declaration keep their own amount, but are all declared on its due date
            const inFirst = periodEnd <= firstEnd;
            const from = periodStart < s.activityStart ? s.activityStart : periodStart;
            const c = sumBetween(from, periodEnd);
            const name = monthly ? `${MONTHS_FR[i]} ${year}` : `T${i + 1} ${year}`;
            // French elision before a vowel: « d’avril », « d’août », « d’octobre »
            const label = monthly ? `${/^[aeiouéèâ]/i.test(name) ? 'd’' : 'de '}${name}` : `du ${name}`;
            out.push({
                autoKey: monthly ? `urssaf:${year}-${pad(i + 1)}` : `urssaf:${year}-Q${i + 1}`,
                kind: 'urssaf',
                title: inFirst ? `Première déclaration URSSAF : ${name}` : `Déclaration URSSAF ${label}`,
                // URSSAF moves due dates falling on a weekend or holiday to the next business day
                dueOn: inFirst ? firstDue : nextBusinessDay(lastDayOfMonth(year, monthly ? i + 1 : i * 3 + 3)),
                amount: c.urssaf,
                periodStart: from,
                periodEnd,
                ...(inFirst && {firstDeclaration: true}),
                note: inFirst
                    ? `CA à déclarer : ${eur(c.ca)}. La 1re déclaration regroupe la période du ${frDate(s.activityStart)} au ${frDate(firstEnd)}, pour laisser au moins 90 jours avant le premier paiement : vérifie la date sur ton espace URSSAF.`
                    : `CA à déclarer : ${eur(c.ca)}`,
            });
        }

        // CFE: initial declaration in the first year, then payment on December 15
        if (year === startYear) {
            out.push({
                autoKey: `cfe-decl:${year}`,
                kind: 'cfe',
                title: 'Déclaration initiale CFE (formulaire 1447-C-SD)',
                dueOn: `${year}-12-31`,
                amount: null,
                note: 'À faire sur impots.gouv.fr (espace professionnel) l’année de création.',
            });
        }
        if (!isCfeExempt(year, s)) {
            out.push({
                autoKey: `cfe:${year}`,
                kind: 'cfe',
                title: `Paiement CFE ${year}`,
                dueOn: `${year}-12-15`,
                amount: annual.cfeAmount || null,
                note: 'Avis disponible dans l’espace professionnel impots.gouv.fr (mi-novembre).',
            });
        }

        // Income tax return (previous year's revenue on form 2042-C-PRO)
        if (year - 1 >= startYear) {
            const prev = computeYear(year - 1, items, s);
            const allUnderVl = prev.ca > 0 && prev.caUnderVl === prev.ca;
            const partlyUnderVl = prev.caUnderVl > 0 && !allUnderVl;
            out.push({
                autoKey: `ir:${year}`,
                kind: 'impot',
                title: `Déclaration de revenus ${year} (CA ${year - 1})`,
                dueOn: `${year}-05-31`,
                amount: allUnderVl ? null : prev.incomeTaxEstimate,
                note: `Déclarer ${eur(prev.ca)} de CA sur la 2042-C-PRO. Date limite exacte selon votre département (fin mai / début juin).${
                    allUnderVl ? ' Impôt déjà payé via le versement libératoire.' : ''
                }${
                    partlyUnderVl
                        ? ` Dont ${eur(prev.caUnderVl)} sous versement libératoire (impôt déjà payé sur cette part).`
                        : ''
                }`,
            });
        }
    }

    return out.sort((a, b) => a.dueOn.localeCompare(b.dueOn));
}
