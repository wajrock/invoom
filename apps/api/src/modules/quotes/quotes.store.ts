import {eq} from 'drizzle-orm';
import type {Deps} from '../../core/deps.ts';
import {quotes} from '../../db/schema/index.ts';
import {isExpired} from './quote.ts';
import type {StoredQuote} from './quote.schema.ts';

const today = () => new Date().toISOString().slice(0, 10);

function toQuote(cipher: Deps['cipher'], row: {id: string; data: Buffer}) {
    const q = cipher.decryptJson<StoredQuote>(row.data);
    return {id: row.id, ...q, expired: isExpired(q, today())};
}
export type QuoteRecord = ReturnType<typeof toQuote>;

/** Newest first */
export async function listQuotes({db, cipher}: Deps): Promise<QuoteRecord[]> {
    const rows = await db.select({id: quotes.id, data: quotes.data}).from(quotes);
    return rows
        .map((r) => toQuote(cipher, r))
        .sort((a, b) => b.issuedOn.localeCompare(a.issuedOn) || b.number.localeCompare(a.number));
}

export async function getQuote({db, cipher}: Deps, id: string): Promise<QuoteRecord | null> {
    const [row] = await db.select({id: quotes.id, data: quotes.data}).from(quotes).where(eq(quotes.id, id));
    return row ? toQuote(cipher, row) : null;
}
