import {Component, computed, inject, signal} from '@angular/core';
import {NgIcon, provideIcons} from '@ng-icons/core';
import {lucideFileCheck, lucideFileText, lucidePencil} from '@ng-icons/lucide';
import {BrnDialogRef, injectBrnDialogContext} from '@spartan-ng/brain/dialog';
import {toast} from '@spartan-ng/brain/sonner';
import {HlmButtonImports} from '@spartan-ng/helm/button';
import {HlmDialogImports, HlmDialogService} from '@spartan-ng/helm/dialog';
import {errorMessage} from '../../../core/http/error-message';
import {FrDatePipe} from '../../../shared/pipes/fr-date.pipe';
import {MoneyPipe} from '../../../shared/pipes/money.pipe';
import {Avatar} from '../../../shared/ui/avatar/avatar';
import {DetailFooter} from '../../../shared/ui/detail-footer/detail-footer';
import {openDocumentViewer} from '../../../shared/ui/document-viewer/document-viewer';
import {drawerOptions} from '../../../shared/ui/drawer/drawer';
import {SegmentedControl, type SegmentOption} from '../../../shared/ui/segmented-control/segmented-control';
import type {InvoiceLine} from '../../invoices/invoice.models';
import {QUOTE_STATUS_LABELS, quoteTotal, type Quote, type QuoteStatus} from '../quote.models';
import {QuotesApi} from '../quotes.api';
import {QuoteStatusBadge} from '../quote-status-badge';

export interface QuoteDetailContext {
    quote: Quote;
    /** Called when the status changes from the card */
    changed: (quote: Quote) => void;
}

export type QuoteDetailAction = 'edit' | 'invoice' | 'delete';

/** Opens the quote card; emits the action picked, or undefined when closed. */
export function openQuoteDetail(dialog: HlmDialogService, context: QuoteDetailContext) {
    return dialog.open<QuoteDetailAction | undefined, QuoteDetailContext>(QuoteDetail, drawerOptions(context)).closed$;
}

const STATUS_OPTIONS: SegmentOption<QuoteStatus>[] = (['draft', 'sent', 'accepted', 'declined'] as const).map(
    (value) => ({value, label: QUOTE_STATUS_LABELS[value]}),
);

/** Quote card: amount, status, dates, lines and PDF; leads to the form, the invoice or the deletion. */
@Component({
    selector: 'app-quote-detail',
    imports: [
        NgIcon,
        FrDatePipe,
        MoneyPipe,
        HlmButtonImports,
        HlmDialogImports,
        Avatar,
        DetailFooter,
        SegmentedControl,
        QuoteStatusBadge,
    ],
    providers: [provideIcons({lucideFileCheck, lucideFileText, lucidePencil})],
    host: {class: 'contents'},
    templateUrl: './quote-detail.html',
})
export class QuoteDetail {
    private readonly api = inject(QuotesApi);
    private readonly dialog = inject(HlmDialogService);
    protected readonly ref = inject<BrnDialogRef<QuoteDetailAction | undefined>>(BrnDialogRef);
    private readonly ctx = injectBrnDialogContext<QuoteDetailContext>();

    protected readonly quote = signal(this.ctx.quote);
    protected readonly total = computed(() => quoteTotal(this.quote()));
    protected readonly statusOptions = STATUS_OPTIONS;
    protected readonly saving = signal(false);

    protected async setStatus(status: QuoteStatus) {
        const q = this.quote();
        if (status === q.status || this.saving()) return;
        this.saving.set(true);
        try {
            const saved = await this.api.setStatus(q.id, status);
            this.quote.set(saved);
            this.ctx.changed(saved);
        } catch (err) {
            toast.error(errorMessage(err));
        } finally {
            this.saving.set(false);
        }
    }

    protected lineTotal(l: InvoiceLine) {
        return Math.round(l.quantity * l.unitPrice);
    }

    protected openPdf(lang: 'fr' | 'en') {
        const q = this.quote();
        const title = lang === 'en' ? 'Quote' : 'Devis';
        const url = this.api.pdfUrl(q.id, lang);
        openDocumentViewer(this.dialog, {
            title: `${title} ${q.number}`,
            source: {url},
            fileName: `${title}-${q.number.replace(/^#/, '')}.pdf`,
        });
    }

    protected close(action?: QuoteDetailAction) {
        this.ref.close(action);
    }
}
