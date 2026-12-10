import {Component, computed, input} from '@angular/core';
import {QUOTE_STATUS_LABELS, type Quote} from './quote.models';

const TONES = {
    draft: 'bg-muted text-muted-foreground',
    sent: 'bg-primary/10 text-primary',
    accepted: 'bg-success/12 text-success',
    declined: 'bg-destructive/10 text-destructive',
    expired: 'bg-warning/15 text-warning',
    invoiced: 'bg-success/12 text-success',
};

/** Status pill; a sent quote past its validity shows as expired, an invoiced one as invoiced. */
@Component({
    selector: 'app-quote-status-badge',
    host: {class: 'shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium', '[class]': 'tone()'},
    template: `{{ label() }}`,
})
export class QuoteStatusBadge {
    readonly quote = input.required<Pick<Quote, 'status' | 'expired' | 'invoice'>>();

    private readonly key = computed(() => {
        const q = this.quote();
        return q.invoice ? 'invoiced' : q.expired ? 'expired' : q.status;
    });
    protected readonly tone = computed(() => TONES[this.key()]);
    protected readonly label = computed(() => {
        const k = this.key();
        return k === 'invoiced' ? 'Facturé' : k === 'expired' ? 'Expiré' : QUOTE_STATUS_LABELS[k];
    });
}
