import {eq, sql} from 'drizzle-orm';
import type {Context} from 'hono';
import {Hono} from 'hono';
import {HTTPException} from 'hono/http-exception';
import type {Deps} from '../../core/deps.ts';
import {notFound, parseJson, uuidParam} from '../../core/http.ts';
import {quotes} from '../../db/schema/index.ts';
import type {Client} from '../clients/client.schema.ts';
import {getClient} from '../clients/clients.store.ts';
import {getCompany} from '../company/company.store.ts';
import type {InvoiceLang} from '../invoices/pdf/labels.ts';
import {renderInvoicePdf} from '../invoices/pdf/render-invoice.ts';
import {nextQuoteNumber, quoteFileName} from './quote.ts';
import {quoteSchema, quoteStatusSchema, type Quote, type StoredQuote} from './quote.schema.ts';
import {getQuote, listQuotes, type QuoteRecord} from './quotes.store.ts';

/** Arbitrary Postgres advisory lock key that serializes quote numbering. */
const QUOTE_NUMBER_LOCK = 72_461_002;

const langOf = (c: Context): InvoiceLang => (c.req.query('lang') === 'en' ? 'en' : 'fr');

/** Quotes: drafted, sent, then accepted (and invoiced) or declined. PDFs are rendered on demand. */
export const quoteRoutes = (deps: Deps) => {
    const {db, cipher} = deps;

    /** The client from the book, or else the copy frozen when the quote was saved. */
    async function resolveClient(quote: Quote, existing: QuoteRecord | null): Promise<Client> {
        const current = await getClient(deps, quote.clientId);
        if (current) {
            const {id, ...client} = current;
            void id;
            return client;
        }
        if (existing?.clientId === quote.clientId) return existing.client;
        throw new HTTPException(400, {message: 'Client introuvable'});
    }

    async function renderPdf(quote: Quote, client: Client, lang: InvoiceLang) {
        const invoice = {...quote, dueOn: quote.validUntil};
        return renderInvoicePdf({invoice, client, company: await getCompany(deps), lang, kind: 'quote'});
    }

    const pdfResponse = (c: Context, pdf: Buffer, number: string, lang: InvoiceLang) =>
        c.body(new Uint8Array(pdf), 200, {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="${quoteFileName(number, lang)}"`,
            'Cache-Control': 'private, no-store',
        });

    async function save(quote: Quote, existing: QuoteRecord | null): Promise<string> {
        const client = await resolveClient(quote, existing);
        const data: StoredQuote = {...quote, client, invoice: existing?.invoice ?? null};
        return db.transaction(async (tx) => {
            // Lock and check in one transaction so two concurrent saves can't take the same number
            await tx.execute(sql`select pg_advisory_xact_lock(${QUOTE_NUMBER_LOCK})`);
            const number = quote.number.trim().toLowerCase();
            const clash = (await tx.select({id: quotes.id, data: quotes.data}).from(quotes))
                .filter((r) => r.id !== existing?.id)
                .map((r) => cipher.decryptJson<StoredQuote>(r.data))
                .find((q) => q.number.trim().toLowerCase() === number);
            if (clash) {
                throw new HTTPException(409, {
                    message: `Le numéro ${quote.number} est déjà utilisé (${clash.client.name})`,
                });
            }
            const values = {issuedOn: quote.issuedOn, validUntil: quote.validUntil, data: cipher.encryptJson(data)};
            if (existing) {
                await tx.update(quotes).set(values).where(eq(quotes.id, existing.id));
                return existing.id;
            }
            const [row] = await tx.insert(quotes).values(values).returning({id: quotes.id});
            return row.id;
        });
    }

    return (
        new Hono()
            .get('/', async (c) => c.json(await listQuotes(deps)))
            .get('/next-number', async (c) => {
                const year = Number(c.req.query('year')) || new Date().getUTCFullYear();
                const numbers = (await listQuotes(deps)).map((q) => q.number);
                return c.json({number: nextQuoteNumber(numbers, year)});
            })
            // A quote being edited, before it is saved
            .post('/preview', async (c) => {
                const lang = langOf(c);
                const quote = await parseJson(c, quoteSchema);
                const client = await resolveClient(quote, null);
                return pdfResponse(c, await renderPdf(quote, client, lang), quote.number, lang);
            })
            .post('/', async (c) => {
                const id = await save(await parseJson(c, quoteSchema), null);
                return c.json(await getQuote(deps, id), 201);
            })
            .put('/:id', async (c) => {
                const existing = (await getQuote(deps, uuidParam(c))) ?? notFound();
                const id = await save(await parseJson(c, quoteSchema), existing);
                return c.json(await getQuote(deps, id));
            })
            .put('/:id/status', async (c) => {
                const existing = (await getQuote(deps, uuidParam(c))) ?? notFound();
                const {status} = await parseJson(c, quoteStatusSchema);
                const {id, expired, ...stored} = existing;
                void expired;
                await db
                    .update(quotes)
                    .set({data: cipher.encryptJson({...stored, status} satisfies StoredQuote)})
                    .where(eq(quotes.id, id));
                return c.json(await getQuote(deps, id));
            })
            .get('/:id/pdf', async (c) => {
                const lang = langOf(c);
                const quote = (await getQuote(deps, uuidParam(c))) ?? notFound();
                return pdfResponse(c, await renderPdf(quote, quote.client, lang), quote.number, lang);
            })
            // The invoice issued from it keeps its own copy of the lines
            .delete('/:id', async (c) => {
                await db.delete(quotes).where(eq(quotes.id, uuidParam(c)));
                return c.body(null, 204);
            })
    );
};
