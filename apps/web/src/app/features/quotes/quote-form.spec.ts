import {emptyLine} from '../invoices/invoice-form';
import {quoteTerms} from '../invoices/invoice-defaults';
import {buildQuote} from './quote-form';

const form = {
    clientId: 'c1',
    number: 'D2026-001',
    issuedOn: '2026-03-01',
    dueOn: '2026-03-31',
    periodFrom: '',
    periodTo: '',
    currency: 'EUR',
    vatRate: '0',
    english: false,
    termsFr: '',
    termsEn: '',
    eurAmount: '',
};
const line = {...emptyLine(), label: 'Audit', unitPrice: '1200'};

describe('quote form', () => {
    it('builds the quote, valid until the form due date', () => {
        const q = buildQuote(form, [line], 'draft');
        expect(q).toEqual(expect.objectContaining({validUntil: '2026-03-31', status: 'draft'}));
    });

    it('refuses a validity date before the quote date', () => {
        expect(buildQuote({...form, dueOn: '2026-02-01'}, [line], 'draft')).toBe(
            'La date de validité précède la date du devis',
        );
    });

    it('words the invoice terms for a quote', () => {
        expect(quoteTerms({fr: 'Cette facture concerne…', en: 'This invoice relates…'})).toEqual({
            fr: 'Ce devis concerne…',
            en: 'This quote relates…',
        });
    });
});
