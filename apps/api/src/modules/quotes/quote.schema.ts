import {z} from 'zod';
import {currencyCode, isoDate} from '../../core/validation.ts';
import type {Client} from '../clients/client.schema.ts';
import {documentNumber, invoiceLineSchema} from '../invoices/invoice.schema.ts';

/** "Expired" is not stored: a sent quote past its validity date is shown as expired. */
export const QUOTE_STATUSES = ['draft', 'sent', 'accepted', 'declined'] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

/** Same content as an invoice, valid until a date instead of due on one. */
export const quoteSchema = z
    .object({
        clientId: z.uuid(),
        number: documentNumber,
        issuedOn: isoDate,
        validUntil: isoDate,
        periodFrom: isoDate.nullable().default(null),
        periodTo: isoDate.nullable().default(null),
        currency: currencyCode.default('EUR'),
        vatRate: z.number().min(0).max(1).default(0),
        lines: z.array(invoiceLineSchema).min(1, 'Au moins une ligne').max(30),
        english: z.boolean().default(false),
        termsFr: z.string().max(4000).default(''),
        termsEn: z.string().max(4000).default(''),
        status: z.enum(QUOTE_STATUSES).default('draft'),
    })
    .refine((q) => q.validUntil >= q.issuedOn, {
        message: 'La date de validité précède la date du devis',
        path: ['validUntil'],
    })
    .refine((q) => !q.periodFrom || !q.periodTo || q.periodFrom <= q.periodTo, {
        message: 'Période de prestation invalide',
        path: ['periodTo'],
    });
export type Quote = z.infer<typeof quoteSchema>;

export const quoteStatusSchema = z.object({status: z.enum(QUOTE_STATUSES)});

/** The invoice issued from an accepted quote */
export interface QuoteInvoice {
    paymentId: string;
    number: string;
}

/** Stored encrypted; the client is frozen as it was when the quote was last saved. */
export type StoredQuote = Quote & {client: Client; invoice: QuoteInvoice | null};
