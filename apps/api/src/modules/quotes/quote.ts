import type {Quote} from './quote.schema.ts';

/** Validity offered by default: a month is the usual practice. */
export const DEFAULT_QUOTE_VALIDITY_DAYS = 30;

/** Next DYYYY-NNN number. Quotes have their own sequence, so they never take an invoice number. */
export function nextQuoteNumber(existing: string[], year: number): string {
    const re = new RegExp(`^#?D${year}-(\\d+)$`, 'i');
    let max = 0;
    for (const n of existing) {
        const m = re.exec(n.trim());
        if (m) max = Math.max(max, Number(m[1]));
    }
    return `D${year}-${String(max + 1).padStart(3, '0')}`;
}

/** A sent quote the client did not answer before its validity date. */
export function isExpired(q: Pick<Quote, 'status' | 'validUntil'>, today: string): boolean {
    return q.status === 'sent' && q.validUntil < today;
}

/** Safe file name: "Devis-D2026-001.pdf" / "Quote-D2026-001.pdf". */
export function quoteFileName(number: string, lang: 'fr' | 'en') {
    const safe = number.replace(/^#/, '').replace(/[^\w.-]+/g, '-');
    return `${lang === 'fr' ? 'Devis' : 'Quote'}-${safe}.pdf`;
}

/** The default invoice terms, worded for a quote */
export function quoteTerms(terms: string): string {
    return terms.replace(/\bCette facture\b/g, 'Ce devis').replace(/\bThis invoice\b/g, 'This quote');
}
