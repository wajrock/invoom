import type {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {z} from 'zod';
import {isoDate} from '../../core/validation.ts';
import type {Client} from '../clients/client.schema.ts';
import {invoiceTotals} from '../invoices/invoice.ts';
import {invoiceLineSchema, type InvoiceSettings} from '../invoices/invoice.schema.ts';
import {vatMentions, vatRegime, withVatMention} from '../invoices/vat-mention.ts';
import {DEFAULT_QUOTE_VALIDITY_DAYS, quoteTerms} from '../quotes/quote.ts';
import {QUOTE_STATUSES, type StoredQuote} from '../quotes/quote.schema.ts';
import {addDays, invoicePlan, today} from './mcp.data.ts';
import {type ApiCall, destructive, id, readOnly, text, write} from './mcp.shared.ts';

type QuoteRow = StoredQuote & {id: string; expired: boolean};

const summarize = ({client, lines, termsFr, termsEn, ...q}: QuoteRow) => {
    void termsFr;
    void termsEn;
    return {...q, client: client.name, totalExclTax: invoiceTotals({lines, vatRate: q.vatRate}).ht, lines};
};

/** Quotes: list, create (preview first), status, invoicing, deletion */
export function registerQuoteTools(server: McpServer, api: ApiCall) {
    const find = async (quoteId: string) => {
        const q = (await api<QuoteRow[]>('GET', '/api/quotes')).find((r) => r.id === quoteId);
        if (!q) throw new Error('Devis introuvable');
        return q;
    };

    server.registerTool(
        'list_quotes',
        {
            title: 'Devis',
            description:
                'Devis, du plus récent au plus ancien. Statuts : draft (brouillon), sent (envoyé), accepted, declined ; expired = envoyé et validité dépassée. invoice = facture émise depuis le devis.',
            inputSchema: {
                status: z.enum([...QUOTE_STATUSES, 'expired']).optional(),
                client: z.string().optional().describe('Nom du client (recherche partielle)'),
            },
            annotations: readOnly,
        },
        async ({status, client}) => {
            const q = client?.toLowerCase();
            const rows = await api<QuoteRow[]>('GET', '/api/quotes');
            return text(
                rows
                    .filter((r) => !status || (status === 'expired' ? r.expired : r.status === status && !r.expired))
                    .filter((r) => !q || r.client.name.toLowerCase().includes(q))
                    .map(summarize),
            );
        },
    );
    server.registerTool(
        'create_quote',
        {
            title: 'Créer un devis',
            description:
                'Crée un devis en brouillon, avec les conditions par défaut et la mention TVA du client. Sans confirm : aperçu seulement.',
            inputSchema: {
                clientId: id.describe('Client (list_clients)'),
                lines: z.array(invoiceLineSchema).min(1).max(30).describe('Lignes ; unitPrice en centimes HT'),
                issuedOn: isoDate.optional().describe('Date du devis (défaut : aujourd’hui)'),
                validityDays: z
                    .number()
                    .int()
                    .min(1)
                    .max(365)
                    .optional()
                    .describe(`Durée de validité en jours (défaut : ${DEFAULT_QUOTE_VALIDITY_DAYS})`),
                periodFrom: isoDate.optional(),
                periodTo: isoDate.optional(),
                english: z.boolean().optional().describe('Version anglaise en plus (défaut : selon le client)'),
                confirm: z.boolean().default(false).describe('true pour créer réellement le devis'),
            },
            annotations: write,
        },
        async (input) => {
            const client = (await api<(Client & {id: string})[]>('GET', '/api/clients')).find(
                (c) => c.id === input.clientId,
            );
            if (!client) throw new Error('Client introuvable');
            const settings = await api<InvoiceSettings>('GET', '/api/invoices/settings');
            const issuedOn = input.issuedOn ?? today();
            const {number} = await api<{number: string}>('GET', `/api/quotes/next-number?year=${issuedOn.slice(0, 4)}`);
            const english = input.english ?? client.english;
            const mention = vatMentions(issuedOn)[vatRegime(client)];
            const quote = {
                clientId: client.id,
                number,
                issuedOn,
                validUntil: addDays(issuedOn, input.validityDays ?? DEFAULT_QUOTE_VALIDITY_DAYS),
                periodFrom: input.periodFrom ?? null,
                periodTo: input.periodTo ?? null,
                currency: client.currency,
                vatRate: 0,
                lines: input.lines,
                english,
                termsFr: withVatMention(quoteTerms(settings.termsFr), mention.fr),
                termsEn: english ? withVatMention(quoteTerms(settings.termsEn), mention.en) : '',
                status: 'draft' as const,
            };
            const summary = {
                number,
                client: client.name,
                issuedOn,
                validUntil: quote.validUntil,
                currency: client.currency,
                totalExclTax: invoiceTotals(quote).ht,
                english,
                lines: input.lines,
            };
            if (!input.confirm) return text({preview: true, ...summary});
            const saved = await api<QuoteRow>('POST', '/api/quotes', quote);
            return text({created: true, ...summarize(saved)});
        },
    );
    server.registerTool(
        'set_quote_status',
        {
            title: 'Statut d’un devis',
            description: 'Marque un devis envoyé, accepté, refusé, ou le remet en brouillon.',
            inputSchema: {id, status: z.enum(QUOTE_STATUSES)},
            annotations: write,
        },
        async ({id: quoteId, status}) =>
            text(summarize(await api<QuoteRow>('PUT', `/api/quotes/${quoteId}/status`, {status}))),
    );
    server.registerTool(
        'invoice_quote',
        {
            title: 'Facturer un devis',
            description:
                'Crée la facture d’un devis (mêmes lignes et client) ; le devis passe en accepté. Sans confirm : aperçu seulement.',
            inputSchema: {
                id,
                issuedOn: isoDate.optional().describe('Date de la facture (défaut : aujourd’hui)'),
                paymentDays: z.number().int().min(0).max(120).optional().describe('Délai de paiement en jours'),
                eurAmount: z.number().int().optional().describe('Montant reçu en centimes d’euro, devis en devise'),
                confirm: z.boolean().default(false).describe('true pour créer réellement la facture'),
            },
            annotations: write,
        },
        async ({id: quoteId, confirm, ...input}) => {
            const quote = await find(quoteId);
            if (quote.invoice) throw new Error(`Ce devis est déjà facturé (facture ${quote.invoice.number})`);
            const plan = await invoicePlan(api, {
                ...input,
                clientId: quote.clientId,
                lines: quote.lines,
                periodFrom: quote.periodFrom ?? undefined,
                periodTo: quote.periodTo ?? undefined,
                english: quote.english,
                currency: quote.currency,
                vatRate: quote.vatRate,
                quoteId,
            });
            const summary = {...plan.summary, quote: quote.number};
            if (!confirm) return text({preview: true, ...summary});
            const saved = await api('POST', '/api/invoices', plan.request);
            return text({created: true, ...summary, payment: saved});
        },
    );
    server.registerTool(
        'delete_quote',
        {
            title: 'Supprimer un devis',
            description: 'Supprime le devis. Une facture émise depuis ce devis reste intacte.',
            inputSchema: {id},
            annotations: destructive,
        },
        async ({id: quoteId}) => text(await api('DELETE', `/api/quotes/${quoteId}`).then(() => ({deleted: quoteId}))),
    );
}
