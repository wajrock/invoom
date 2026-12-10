import assert from 'node:assert/strict';
import {test} from 'node:test';
import {clientSchema} from '../clients/client.schema.ts';
import {renderInvoicePdf} from '../invoices/pdf/render-invoice.ts';
import {isExpired, nextQuoteNumber, quoteFileName} from './quote.ts';
import {quoteSchema} from './quote.schema.ts';

const valid = {
    clientId: '6f1c2a4e-8d3b-4c5a-9e7f-1a2b3c4d5e6f',
    number: 'D2026-001',
    issuedOn: '2026-03-01',
    validUntil: '2026-03-31',
    lines: [{label: 'Audit', quantity: 1, unitPrice: 1_200_00}],
};

test('nextQuoteNumber has its own yearly sequence, apart from invoices', () => {
    assert.equal(nextQuoteNumber([], 2026), 'D2026-001');
    assert.equal(nextQuoteNumber(['D2026-004', 'd2026-002', '2026-010', 'D2025-020'], 2026), 'D2026-005');
});

test('quote: a new quote is a draft, valid on or after its date', () => {
    assert.equal(quoteSchema.parse(valid).status, 'draft');
    assert.equal(quoteSchema.safeParse({...valid, validUntil: '2026-02-28'}).success, false);
    assert.equal(quoteSchema.safeParse({...valid, status: 'expired'}).success, false);
});

test('isExpired: only a sent quote past its validity date', () => {
    const q = {validUntil: '2026-03-31'};
    assert.equal(isExpired({...q, status: 'sent'}, '2026-04-01'), true);
    assert.equal(isExpired({...q, status: 'sent'}, '2026-03-31'), false);
    assert.equal(isExpired({...q, status: 'draft'}, '2026-04-01'), false);
    assert.equal(isExpired({...q, status: 'accepted'}, '2026-04-01'), false);
});

test('quoteFileName produces a safe file name', () => {
    assert.equal(quoteFileName('#D2026-001', 'fr'), 'Devis-D2026-001.pdf');
    assert.equal(quoteFileName('D2026/001', 'en'), 'Quote-D2026-001.pdf');
});

test('a quote renders as a PDF', async () => {
    const quote = quoteSchema.parse(valid);
    const pdf = await renderInvoicePdf({
        invoice: {...quote, dueOn: quote.validUntil},
        client: clientSchema.parse({name: 'Studio Aurora'}),
        company: {fields: []},
        lang: 'fr',
        kind: 'quote',
    });
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
});
