import {parseLines, parseVatRate, vatRateToInput, type InvoiceForm, type LineForm} from '../invoices/invoice-form';
import type {Quote, QuoteInput, QuoteStatus} from './quote.models';

/** The invoice form holds a quote too: its due date is the validity date */
export function buildQuote(f: InvoiceForm, lineForms: LineForm[], status: QuoteStatus): QuoteInput | string {
    if (!f.clientId) return 'Choisis un client';
    if (!f.number.trim()) return 'Numéro de devis requis';
    if (!f.issuedOn || !f.dueOn) return 'Dates du devis et de validité requises';
    if (f.dueOn < f.issuedOn) return 'La date de validité précède la date du devis';
    if (f.periodFrom && f.periodTo && f.periodFrom > f.periodTo) return 'Période de prestation invalide';
    const vatRate = parseVatRate(f.vatRate);
    if (vatRate === null) return 'Taux de TVA invalide';
    const lines = parseLines(lineForms);
    if (typeof lines === 'string') return lines;
    return {
        clientId: f.clientId,
        number: f.number.trim(),
        issuedOn: f.issuedOn,
        validUntil: f.dueOn,
        periodFrom: f.periodFrom || null,
        periodTo: f.periodTo || null,
        currency: f.currency,
        vatRate,
        lines,
        english: f.english,
        termsFr: f.termsFr,
        termsEn: f.termsEn,
        status,
    };
}

/** Form values of a saved quote */
export function quoteForm(q: Quote): InvoiceForm {
    return {
        clientId: q.clientId,
        number: q.number,
        issuedOn: q.issuedOn,
        dueOn: q.validUntil,
        periodFrom: q.periodFrom ?? '',
        periodTo: q.periodTo ?? '',
        currency: q.currency,
        vatRate: vatRateToInput(q.vatRate),
        english: q.english,
        termsFr: q.termsFr,
        termsEn: q.termsEn,
        eurAmount: '',
    };
}
