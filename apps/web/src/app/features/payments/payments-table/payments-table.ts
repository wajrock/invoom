import {Component, computed, inject, input, output} from '@angular/core';
import {NgIcon, provideIcons} from '@ng-icons/core';
import {
    lucideCalendar,
    lucideCircleCheck,
    lucideClock,
    lucideEllipsis,
    lucideFilePlus,
    lucideFileText,
    lucidePencil,
    lucideTrash2,
} from '@ng-icons/lucide';
import {HlmBadgeImports} from '@spartan-ng/helm/badge';
import {HlmButtonImports} from '@spartan-ng/helm/button';
import {HlmDropdownMenuImports} from '@spartan-ng/helm/dropdown-menu';
import {HlmTableImports} from '@spartan-ng/helm/table';
import {EurPipe} from '../../../shared/pipes/eur.pipe';
import {FrDatePipe} from '../../../shared/pipes/fr-date.pipe';
import {MoneyPipe} from '../../../shared/pipes/money.pipe';
import {Avatar} from '../../../shared/ui/avatar/avatar';
import {formatPeriod} from '../../../shared/utils/dates';
import {
    filesInOrder,
    invoiceNumberLabel,
    invoiceTitle,
    LANG_LABELS,
    groupPayments,
    type Payment,
    type PaymentAction,
} from '../payment.models';
import {InvoiceFileViewer} from '../invoice-file-viewer';

export interface PaymentActionEvent {
    payment: Payment;
    action: PaymentAction;
}

/**
 * Payments table (tablet and desktop), pending first then by month of receipt, scrolling sideways when narrow; a row
 * click opens the payment card.
 */
@Component({
    selector: 'app-payments-table',
    imports: [
        NgIcon,
        Avatar,
        EurPipe,
        FrDatePipe,
        MoneyPipe,
        HlmBadgeImports,
        HlmButtonImports,
        HlmDropdownMenuImports,
        HlmTableImports,
    ],
    providers: [
        provideIcons({
            lucideCalendar,
            lucideCircleCheck,
            lucideClock,
            lucideEllipsis,
            lucideFilePlus,
            lucideFileText,
            lucidePencil,
            lucideTrash2,
        }),
    ],
    templateUrl: './payments-table.html',
    styleUrl: './payments-table.css',
})
export class PaymentsTable {
    protected readonly viewer = inject(InvoiceFileViewer);
    protected readonly langLabels = LANG_LABELS;
    protected readonly invoiceTitle = invoiceTitle;
    protected readonly numberLabel = invoiceNumberLabel;
    readonly payments = input.required<Payment[]>();
    readonly action = output<PaymentActionEvent>();
    /** Row click: open the payment card */
    readonly open = output<Payment>();
    protected readonly groups = computed(() => groupPayments(this.payments()));

    protected period(p: Payment) {
        return formatPeriod(p.invoice?.periodFrom, p.invoice?.periodTo);
    }

    protected readonly filesInOrder = filesInOrder;

    protected emit(payment: Payment, action: PaymentAction) {
        this.action.emit({payment, action});
    }
}
