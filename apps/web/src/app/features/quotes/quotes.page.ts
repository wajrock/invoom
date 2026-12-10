import {CdkDrag, CdkDropList, CdkDropListGroup, type CdkDragDrop} from '@angular/cdk/drag-drop';
import {NgTemplateOutlet} from '@angular/common';
import {Component, computed, inject, signal} from '@angular/core';
import {NgIcon, provideIcons} from '@ng-icons/core';
import {lucidePlus} from '@ng-icons/lucide';
import {toast} from '@spartan-ng/brain/sonner';
import {HlmButtonImports} from '@spartan-ng/helm/button';
import {HlmDialogService} from '@spartan-ng/helm/dialog';
import {HlmSkeletonImports} from '@spartan-ng/helm/skeleton';
import {errorMessage} from '../../core/http/error-message';
import {EurPipe} from '../../shared/pipes/eur.pipe';
import {FrDatePipe} from '../../shared/pipes/fr-date.pipe';
import {MoneyPipe} from '../../shared/pipes/money.pipe';
import {Confirm} from '../../shared/ui/confirm/confirm';
import {EmptyState} from '../../shared/ui/empty-state/empty-state';
import {PageHeader} from '../../shared/ui/page-header/page-header';
import type {Client} from '../clients/client.models';
import {ClientsApi} from '../clients/clients.api';
import {openInvoiceDialog} from '../invoices/invoice-dialog/invoice-dialog';
import type {Payment} from '../payments/payment.models';
import {PaymentsApi} from '../payments/payments.api';
import {openQuoteDetail} from './quote-detail/quote-detail';
import {openQuoteDialog} from './quote-dialog/quote-dialog';
import {QuoteStatusBadge} from './quote-status-badge';
import {QUOTE_COLUMNS, quoteTotal, type Quote, type QuoteStatus} from './quote.models';

type QuoteFilter = QuoteStatus | 'all';

/** List filters, in the order of the user's attention: what awaits an answer first */
const FILTER_ORDER: QuoteFilter[] = ['all', 'sent', 'accepted', 'declined', 'draft'];
import {QuotesApi} from './quotes.api';

/**
 * Quotes by status: a board on wide screens, where cards move between columns; a list filtered by status below,
 * where four columns would be too narrow.
 */
@Component({
    selector: 'app-quotes',
    imports: [
        CdkDrag,
        CdkDropList,
        CdkDropListGroup,
        NgTemplateOutlet,
        NgIcon,
        EurPipe,
        FrDatePipe,
        MoneyPipe,
        HlmButtonImports,
        HlmSkeletonImports,
        EmptyState,
        PageHeader,
        QuoteStatusBadge,
    ],
    providers: [provideIcons({lucidePlus})],
    templateUrl: './quotes.page.html',
})
export class QuotesPage {
    private readonly api = inject(QuotesApi);
    private readonly clientsApi = inject(ClientsApi);
    private readonly paymentsApi = inject(PaymentsApi);
    private readonly confirm = inject(Confirm);
    private readonly dialog = inject(HlmDialogService);

    protected readonly quotes = signal<Quote[] | null>(null);
    private readonly clients = signal<Client[]>([]);
    private readonly payments = signal<Payment[]>([]);
    protected readonly error = signal('');
    protected readonly total = quoteTotal;

    protected readonly columns = computed(() => {
        const list = this.quotes() ?? [];
        return QUOTE_COLUMNS.map((col) => {
            const items = list.filter((q) => q.status === col.status);
            // Amounts in euros only: a column mixing currencies can't be summed
            const eur = items.filter((q) => q.currency === 'EUR');
            return {
                ...col,
                items,
                eurTotal: eur.reduce((s, q) => s + quoteTotal(q), 0),
                allEur: eur.length === items.length,
            };
        });
    });

    protected readonly filter = signal<QuoteFilter>('all');

    protected readonly filters = computed(() => {
        const list = this.quotes() ?? [];
        return FILTER_ORDER.map((value) => ({
            value,
            label: value === 'all' ? 'Tout' : QUOTE_COLUMNS.find((c) => c.status === value)!.label,
            count: value === 'all' ? list.length : list.filter((q) => q.status === value).length,
        }));
    });

    protected readonly listed = computed(() => {
        const f = this.filter();
        return (this.quotes() ?? []).filter((q) => f === 'all' || q.status === f);
    });

    constructor() {
        void this.load();
    }

    async load() {
        try {
            const [quotes, clients, payments] = await Promise.all([
                this.api.list(),
                this.clientsApi.list(),
                this.paymentsApi.list(),
            ]);
            this.clients.set(clients);
            this.payments.set(payments);
            this.quotes.set(quotes);
        } catch (err) {
            this.error.set(errorMessage(err));
        }
    }

    private replace(saved: Quote) {
        this.quotes.update((list) => list?.map((q) => (q.id === saved.id ? saved : q)) ?? null);
    }

    /** Moved to another column: the status changes right away, and comes back if the API refuses */
    async drop(event: CdkDragDrop<QuoteStatus, QuoteStatus, Quote>) {
        const quote = event.item.data;
        const status = event.container.data;
        if (quote.status === status) return;
        this.replace({...quote, status, expired: status === 'sent' && quote.expired});
        try {
            this.replace(await this.api.setStatus(quote.id, status));
        } catch (err) {
            this.replace(quote);
            toast.error(errorMessage(err));
        }
    }

    detail(quote: Quote) {
        openQuoteDetail(this.dialog, {quote, changed: (q) => this.replace(q)}).subscribe((action) => {
            if (action === 'edit') this.edit(quote.id);
            else if (action === 'invoice') this.invoice(quote.id);
            else if (action === 'delete') void this.remove(quote.id);
        });
    }

    /** By id: the card may have changed the status since it was opened */
    private find(id: string) {
        return this.quotes()?.find((q) => q.id === id);
    }

    edit(id?: string) {
        const quote = id ? this.find(id) : undefined;
        openQuoteDialog(this.dialog, {quote, clients: this.clients(), payments: this.payments()}).subscribe((saved) => {
            if (saved) void this.load();
        });
    }

    invoice(id: string) {
        const quote = this.find(id);
        if (!quote) return;
        openInvoiceDialog(this.dialog, {quote, clients: this.clients(), payments: this.payments()}).subscribe(
            (created) => {
                if (created) void this.load();
            },
        );
    }

    async remove(id: string) {
        const quote = this.find(id);
        if (!quote) return;
        const extra = quote.invoice ? ` La facture ${quote.invoice.number} reste intacte.` : '';
        if (
            !(await this.confirm.ask({
                title: `Supprimer le devis ${quote.number} ?`,
                description: `Le devis sera définitivement supprimé.${extra}`,
                confirmLabel: 'Supprimer',
                destructive: true,
            }))
        )
            return;
        try {
            await this.api.delete(quote.id);
            toast.success('Devis supprimé');
            await this.load();
        } catch (err) {
            toast.error(errorMessage(err));
        }
    }
}
