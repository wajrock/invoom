import {inject, Injectable} from '@angular/core';
import {ApiClient} from '../../core/http/api-client';
import {postPdf} from '../../core/http/post-pdf';
import type {Quote, QuoteInput, QuoteStatus} from './quote.models';

@Injectable({providedIn: 'root'})
export class QuotesApi {
    private readonly api = inject(ApiClient);

    list() {
        return this.api.get<Quote[]>('/api/quotes');
    }
    nextNumber(year: number) {
        return this.api.get<{number: string}>('/api/quotes/next-number', {year});
    }
    create(q: QuoteInput) {
        return this.api.post<Quote>('/api/quotes', q);
    }
    update(id: string, q: QuoteInput) {
        return this.api.put<Quote>(`/api/quotes/${id}`, q);
    }
    setStatus(id: string, status: QuoteStatus) {
        return this.api.put<Quote>(`/api/quotes/${id}/status`, {status});
    }
    delete(id: string) {
        return this.api.delete(`/api/quotes/${id}`);
    }

    /** PDF of a saved quote */
    pdfUrl(id: string, lang: 'fr' | 'en') {
        return `/api/quotes/${id}/pdf?lang=${lang}`;
    }

    /** PDF of the quote being edited */
    preview(body: QuoteInput, lang: 'fr' | 'en'): Promise<Blob> {
        return postPdf(this.api.http, '/api/quotes/preview', body, lang);
    }
}
