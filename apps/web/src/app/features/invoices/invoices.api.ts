import {inject, Injectable} from '@angular/core';
import {ApiClient} from '../../core/http/api-client';
import {postPdf} from '../../core/http/post-pdf';
import type {Payment} from '../payments/payment.models';
import type {GenerateInvoice, InvoiceSettings} from './invoice.models';

@Injectable({providedIn: 'root'})
export class InvoicesApi {
    private readonly api = inject(ApiClient);

    settings() {
        return this.api.get<InvoiceSettings>('/api/invoices/settings');
    }
    saveSettings(s: InvoiceSettings) {
        return this.api.put<InvoiceSettings>('/api/invoices/settings', s);
    }
    nextNumber(year: number) {
        return this.api.get<{number: string}>('/api/invoices/next-number', {year});
    }

    preview(body: GenerateInvoice, lang: 'fr' | 'en'): Promise<Blob> {
        return postPdf(this.api.http, '/api/invoices/preview', body, lang);
    }

    /** Creates (or updates) the payment and stores the generated FR / EN PDFs */
    generate(body: GenerateInvoice) {
        return this.api.post<Payment>('/api/invoices', body);
    }
}
