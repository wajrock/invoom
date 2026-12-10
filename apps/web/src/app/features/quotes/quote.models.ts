import type {ClientInput} from '../clients/client.models';
import type {InvoiceLine} from '../invoices/invoice.models';

export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'declined';

export interface QuoteInput {
    clientId: string;
    number: string;
    issuedOn: string;
    validUntil: string;
    periodFrom: string | null;
    periodTo: string | null;
    currency: string;
    vatRate: number;
    lines: InvoiceLine[];
    english: boolean;
    termsFr: string;
    termsEn: string;
    status: QuoteStatus;
}

export interface Quote extends QuoteInput {
    id: string;
    /** Client details frozen when the quote was saved */
    client: ClientInput;
    /** Invoice issued from the quote */
    invoice: {paymentId: string; number: string} | null;
    /** Sent, and past its validity date without an answer */
    expired: boolean;
}

/** Board columns; an expired quote stays with the sent ones, flagged */
export const QUOTE_COLUMNS: {status: QuoteStatus; label: string}[] = [
    {status: 'draft', label: 'Brouillons'},
    {status: 'sent', label: 'Envoyés'},
    {status: 'accepted', label: 'Acceptés'},
    {status: 'declined', label: 'Refusés'},
];

export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
    draft: 'Brouillon',
    sent: 'Envoyé',
    accepted: 'Accepté',
    declined: 'Refusé',
};

/** Total excluding VAT, in cents of the quote currency */
export function quoteTotal(q: Pick<QuoteInput, 'lines'>): number {
    return q.lines.reduce((sum, l) => sum + Math.round(l.quantity * l.unitPrice), 0);
}
