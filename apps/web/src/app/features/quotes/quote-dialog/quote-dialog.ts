import {Component, inject, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {NgIcon, provideIcons} from '@ng-icons/core';
import {lucideEye} from '@ng-icons/lucide';
import {BrnDialogRef, injectBrnDialogContext} from '@spartan-ng/brain/dialog';
import {toast} from '@spartan-ng/brain/sonner';
import {HlmButtonImports} from '@spartan-ng/helm/button';
import {HlmDialogImports, HlmDialogService} from '@spartan-ng/helm/dialog';
import {HlmSkeletonImports} from '@spartan-ng/helm/skeleton';
import {errorMessage} from '../../../core/http/error-message';
import {guardUnsavedChanges} from '../../../shared/ui/confirm/unsaved-changes';
import {DialogFooter} from '../../../shared/ui/dialog-footer/dialog-footer';
import {openDocumentViewer} from '../../../shared/ui/document-viewer/document-viewer';
import {drawerOptions} from '../../../shared/ui/drawer/drawer';
import {WarningBanner} from '../../../shared/ui/warning-banner/warning-banner';
import {vatRegimeLabel} from '../../clients/countries';
import {InvoiceEditor, type QuoteDialogContext} from '../../invoices/invoice-editor';
import {InvoiceHeader} from '../../invoices/sections/invoice-header';
import {InvoiceLines} from '../../invoices/sections/invoice-lines';
import {InvoiceTerms} from '../../invoices/sections/invoice-terms';
import {buildQuote} from '../quote-form';
import type {Quote, QuoteInput} from '../quote.models';
import {QuotesApi} from '../quotes.api';

/** Opens the quote form in a wide right drawer; emits the saved quote. */
export function openQuoteDialog(dialog: HlmDialogService, context: QuoteDialogContext) {
    return dialog.open<Quote | undefined, QuoteDialogContext>(QuoteDialog, drawerOptions(context, 'wide')).closed$;
}

@Component({
    selector: 'app-quote-dialog',
    imports: [
        FormsModule,
        NgIcon,
        HlmButtonImports,
        HlmDialogImports,
        HlmSkeletonImports,
        DialogFooter,
        InvoiceHeader,
        InvoiceLines,
        InvoiceTerms,
        WarningBanner,
    ],
    providers: [InvoiceEditor, provideIcons({lucideEye})],
    host: {class: 'contents'},
    templateUrl: './quote-dialog.html',
})
export class QuoteDialog {
    private readonly api = inject(QuotesApi);
    private readonly dialog = inject(HlmDialogService);
    protected readonly editor = inject(InvoiceEditor);
    protected readonly ref = inject<BrnDialogRef<Quote | undefined>>(BrnDialogRef);
    private readonly ctx = injectBrnDialogContext<QuoteDialogContext>();

    protected readonly form = this.editor.form;
    protected readonly quote = this.ctx.quote ?? null;
    protected readonly busy = signal(false);
    protected readonly regimeLabel = vatRegimeLabel;
    private readonly guard = guardUnsavedChanges<Quote | undefined>(() => ({
        form: this.form,
        lines: this.editor.lines(),
        customTerms: this.editor.customTerms(),
    }));

    constructor() {
        this.editor
            .initQuote(this.ctx)
            .then(() => this.guard.markPristine())
            .catch((err: unknown) => {
                toast.error(errorMessage(err));
                this.guard.closeSaved(undefined);
            });
    }

    private request(): QuoteInput | null {
        const res = buildQuote(this.form, this.editor.lines(), this.quote?.status ?? 'draft');
        if (typeof res === 'string') {
            toast.error(res);
            return null;
        }
        return res;
    }

    async preview(lang: 'fr' | 'en') {
        const body = this.request();
        if (!body) return;
        this.busy.set(true);
        try {
            const blob = await this.api.preview(body, lang);
            const title = lang === 'en' ? 'Quote' : 'Devis';
            openDocumentViewer(this.dialog, {
                title: `${title} ${body.number}`,
                source: {blob},
                fileName: `${title}-${body.number.replace(/^#/, '')}.pdf`,
            });
        } catch (err) {
            toast.error(errorMessage(err));
        } finally {
            this.busy.set(false);
        }
    }

    async save() {
        const body = this.request();
        if (!body) return;
        this.busy.set(true);
        try {
            const saved = this.quote ? await this.api.update(this.quote.id, body) : await this.api.create(body);
            toast.success(`Devis ${saved.number} enregistré`);
            this.guard.closeSaved(saved);
        } catch (err) {
            toast.error(errorMessage(err));
        } finally {
            this.busy.set(false);
        }
    }
}
