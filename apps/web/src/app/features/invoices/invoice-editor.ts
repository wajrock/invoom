import {inject, Injectable, signal} from '@angular/core';
import {addDays, daysBetween, todayIso} from '../../shared/utils/dates';
import {reactiveForm} from '../../shared/utils/reactive-form';
import type {Client} from '../clients/client.models';
import {vatMentions, vatRegime, type VatRegime} from '../clients/countries';
import {CompanyApi} from '../company/company.api';
import type {Payment} from '../payments/payment.models';
import type {Service} from '../services/service.models';
import {ServicesApi} from '../services/services.api';
import type {Quote} from '../quotes/quote.models';
import {quoteForm} from '../quotes/quote-form';
import {QuotesApi} from '../quotes/quotes.api';
import {
    lastInvoiceOf,
    missingCompanyFields,
    nextDefaults,
    paymentDayOptions,
    paymentPrefill,
    quoteTerms,
    servicesForClient,
    validityDayOptions,
    storedInvoiceForm,
    withClientVat,
    type Terms,
} from './invoice-defaults';
import {emptyLine, invoiceTotals, lineToForm, vatRateToInput, type InvoiceForm, type LineForm} from './invoice-form';
import type {InvoiceSettings, StoredInvoice} from './invoice.models';
import {InvoicesApi} from './invoices.api';

export interface InvoiceDialogContext {
    /** Payment the invoice belongs to (a new payment is created otherwise) */
    payment?: Payment;
    /** Client preselected for a new invoice */
    clientId?: string;
    clients: Client[];
    /** All payments: used to copy the lines of the client's last invoice */
    payments: Payment[];
    /** Quote being invoiced: its client, lines and currency are taken over */
    quote?: Quote;
}

export interface QuoteDialogContext {
    /** Quote being edited (a new one otherwise) */
    quote?: Quote;
    clientId?: string;
    clients: Client[];
    payments: Payment[];
}

/** Default quote validity, in days */
const QUOTE_VALIDITY_DAYS = 30;

const byLabel = (a: {label: string}, b: {label: string}) => a.label.localeCompare(b.label, 'fr');

/**
 * State of the invoice being edited, shared by the dialog sections. A quote is edited the same way: its due date is
 * the validity date.
 */
@Injectable()
export class InvoiceEditor {
    private readonly invoicesApi = inject(InvoicesApi);
    private readonly quotesApi = inject(QuotesApi);
    private readonly companyApi = inject(CompanyApi);
    private readonly servicesApi = inject(ServicesApi);

    private ctx!: InvoiceDialogContext | QuoteDialogContext;
    kind: 'invoice' | 'quote' = 'invoice';
    /** Invoice already generated for the payment */
    stored: StoredInvoice | null = null;

    readonly ready = signal(false);
    readonly clients = signal<Client[]>([]);
    /** Service catalog */
    readonly services = signal<Service[]>([]);
    /** Starts empty: lines are added by hand or from the catalog */
    readonly lines = signal<LineForm[]>([]);
    readonly missingCompany = signal<string[]>([]);
    /** The business's own intra-EU VAT number, printed on the invoice when it has one */
    private readonly companyVat = signal('');
    /** Save the terms and payment delay as defaults for the next invoices */
    readonly saveDefaults = signal(false);
    /** Off: the default terms from the settings, with the client's VAT mention, are used as is */
    readonly customTerms = signal(false);

    /** Shared by the dialog sections, hence signal-backed fields */
    readonly form: InvoiceForm = reactiveForm<InvoiceForm>({
        clientId: '',
        number: '',
        issuedOn: todayIso(),
        dueOn: todayIso(),
        periodFrom: '',
        periodTo: '',
        currency: 'EUR',
        vatRate: '0',
        english: false,
        termsFr: '',
        termsEn: '',
        eurAmount: '',
    });
    /** Edited by hand: no longer derived from the issue date */
    numberTouched = false;
    /** Payment delay: the due date always follows the issue date */
    paymentDays = 7;
    private settings: InvoiceSettings = {paymentDays: 7, termsFr: '', termsEn: ''};

    private async load(ctx: InvoiceDialogContext | QuoteDialogContext) {
        this.ctx = ctx;
        this.clients.set(ctx.clients);
        const [settings, company, services] = await Promise.all([
            this.invoicesApi.settings(),
            this.companyApi.get(),
            this.servicesApi.list(),
        ]);
        this.services.set(services);
        this.settings = settings;
        this.missingCompany.set(missingCompanyFields(company));
        this.companyVat.set(company.fields.find((f) => f.id === 'vat')?.value.trim() ?? '');
    }

    async initQuote(ctx: QuoteDialogContext) {
        this.kind = 'quote';
        await this.load(ctx);
        const q = ctx.quote;
        if (q) {
            Object.assign(this.form, quoteForm(q));
            this.lines.set(q.lines.map(lineToForm));
            this.numberTouched = true;
            this.paymentDays = Math.max(0, daysBetween(q.issuedOn, q.validUntil));
            const d = this.defaultTerms();
            this.customTerms.set(q.termsFr !== d.fr || (q.english && q.termsEn !== d.en));
        } else {
            this.setCustomTerms(false);
            const client = ctx.clientId && this.clients().find((c) => c.id === ctx.clientId);
            if (client) this.applyClient(client);
            this.setPaymentDays(QUOTE_VALIDITY_DAYS);
            await this.suggestNumber();
        }
        this.ready.set(true);
    }

    async init(ctx: InvoiceDialogContext) {
        await this.load(ctx);
        this.stored = ctx.payment?.invoice ?? null;
        const settings = this.settings;

        const s = this.stored;
        const p = ctx.payment;
        if (s) {
            // Already generated: reload exactly what was entered
            Object.assign(this.form, storedInvoiceForm(s, p!.amount));
            this.lines.set(s.lines.map(lineToForm));
            this.numberTouched = true;
            this.paymentDays = Math.max(0, daysBetween(s.issuedOn, s.dueOn));
            const d = this.defaultTerms();
            this.customTerms.set(s.termsFr !== d.fr || (s.english && s.termsEn !== d.en));
        } else {
            this.form.termsFr = settings.termsFr;
            this.form.termsEn = settings.termsEn;
            if (p) this.prefillFromPayment(p);
            else if (ctx.quote) this.prefillFromQuote(ctx.quote);
            else if (ctx.clientId) {
                const client = this.clients().find((c) => c.id === ctx.clientId);
                if (client) this.applyClient(client);
            }
            this.setPaymentDays(settings.paymentDays);
            if (!this.numberTouched) await this.suggestNumber();
        }
        this.ready.set(true);
    }

    /** Payment entered by hand: start from its details */
    private prefillFromPayment(p: Payment) {
        const client = this.clients().find(
            (c) => c.id === p.clientId || c.name.toLowerCase() === p.client.toLowerCase(),
        );
        if (client) this.applyClient(client);
        const prefill = paymentPrefill(p);
        Object.assign(this.form, prefill.form);
        this.lines.set([prefill.line]);
        this.numberTouched = !!p.invoiceNumber;
    }

    /** Accepted quote: same client, lines, currency and period; the invoice terms replace the quote's */
    private prefillFromQuote(q: Quote) {
        const client = this.clients().find((c) => c.id === q.clientId);
        if (client) this.applyClient(client);
        const {periodFrom, periodTo, currency, vatRate, english} = quoteForm(q);
        Object.assign(this.form, {periodFrom, periodTo, currency, vatRate, english});
        this.lines.set(q.lines.map(lineToForm));
    }

    /** Invoice client: address book entry, or the copy frozen in an issued invoice */
    currentClient(): Client | undefined {
        return this.clients().find((c) => c.id === this.form.clientId) ?? (this.stored?.client as Client | undefined);
    }

    /** Client deleted from the address book since the invoice was issued */
    clientMissing() {
        return !!this.form.clientId && !this.clients().some((c) => c.id === this.form.clientId);
    }

    /** Expected regime when the terms lack the client's VAT mention, otherwise null */
    vatMismatch(): VatRegime | null {
        const client = this.currentClient();
        if (!client) return null;
        const regime = vatRegime(client);
        const m = vatMentions(this.form.issuedOn)[regime];
        const ok = this.form.termsFr.includes(m.fr) && (!this.form.english || this.form.termsEn.includes(m.en));
        return ok ? null : regime;
    }

    /**
     * A reverse-charge invoice must carry both VAT numbers, the seller's included, even under the VAT franchise
     * (the number is asked for, free, at the tax office)
     */
    missingOwnVatNumber(): boolean {
        const client = this.currentClient();
        return !!client && vatRegime(client) === 'reverse' && !this.companyVat();
    }

    fixVat() {
        const client = this.currentClient();
        if (client) this.applyVatMention(client);
    }

    /** Settings terms, with the VAT mention of the current client */
    private defaultTerms(): Terms {
        const base = {fr: this.settings.termsFr, en: this.settings.termsEn};
        const terms = this.kind === 'quote' ? quoteTerms(base) : base;
        const client = this.currentClient();
        return client ? withClientVat(terms, client, this.form.issuedOn) : terms;
    }

    setCustomTerms(custom: boolean) {
        this.customTerms.set(custom);
        if (custom) return;
        const d = this.defaultTerms();
        this.form.termsFr = d.fr;
        this.form.termsEn = d.en;
    }

    /** French invoices must carry the VAT mention matching the client (exemption, reverse charge, export). */
    private applyVatMention(client: Client) {
        const terms = withClientVat({fr: this.form.termsFr, en: this.form.termsEn}, client, this.form.issuedOn);
        this.form.termsFr = terms.fr;
        this.form.termsEn = terms.en;
    }

    /** Settings to store when "keep for the next invoices" is on */
    defaultsToSave(): InvoiceSettings {
        const custom = this.customTerms() ? {fr: this.form.termsFr, en: this.form.termsEn} : null;
        return nextDefaults(this.settings, this.paymentDays, custom);
    }

    private async suggestNumber() {
        const api = this.kind === 'quote' ? this.quotesApi : this.invoicesApi;
        const {number} = await api.nextNumber(Number(this.form.issuedOn.slice(0, 4)));
        this.form.number = number;
    }

    /** Client preferences: language, currency and VAT mention. */
    private applyClient(client: Client) {
        this.form.clientId = client.id;
        this.form.english = client.english;
        this.form.currency = client.currency;
        this.applyVatMention(client);
    }

    selectClient(id: string) {
        const client = this.clients().find((c) => c.id === id);
        if (client) this.applyClient(client);
    }

    lastInvoice(): StoredInvoice | undefined {
        const id = this.form.clientId;
        return id && !this.stored ? lastInvoiceOf(this.ctx.payments, id) : undefined;
    }

    copyLastInvoice() {
        const last = this.lastInvoice();
        if (!last) return;
        this.lines.update((list) => [...list, ...last.lines.map(lineToForm)]);
        this.form.vatRate = vatRateToInput(last.vatRate);
    }

    addClient(client: Client) {
        this.clients.update((list) => [...list, client].sort((a, b) => a.name.localeCompare(b.name, 'fr')));
        this.selectClient(client.id);
    }

    setPaymentDays(days: number) {
        this.paymentDays = days;
        if (this.form.issuedOn) this.form.dueOn = addDays(this.form.issuedOn, days);
    }

    paymentDayOptions(): number[] {
        return this.kind === 'quote' ? validityDayOptions(this.paymentDays) : paymentDayOptions(this.paymentDays);
    }

    async setIssuedOn(iso: string) {
        const yearChanged = iso.slice(0, 4) !== this.form.issuedOn.slice(0, 4);
        const codeChanged = iso >= '2027-01-01' !== this.form.issuedOn >= '2027-01-01';
        this.form.issuedOn = iso;
        if (!iso) return;
        this.form.dueOn = addDays(iso, this.paymentDays);
        // Across 1 January 2027 the VAT mention cites another code (CGI, then CIBS)
        const client = this.currentClient();
        if (codeChanged && client) this.applyVatMention(client);
        if (yearChanged && !this.numberTouched && !this.stored) {
            try {
                await this.suggestNumber();
            } catch {
                // The number can still be typed by hand
            }
        }
    }

    servicesFor(): Service[] {
        return servicesForClient(this.services(), this.form.clientId);
    }

    addService(service: Service) {
        this.services.update((list) => [...list, service].sort(byLabel));
    }

    /** Adds a catalog service as a new line. */
    addServiceLine(id: string) {
        const sv = this.services().find((x) => x.id === id);
        if (!sv) return;
        this.lines.update((list) => [...list, lineToForm({...sv, quantity: 1})]);
    }

    addLine() {
        this.lines.update((list) => [...list, emptyLine()]);
    }

    removeLine(l: LineForm) {
        this.lines.update((list) => list.filter((x) => x !== l));
    }

    totals() {
        return invoiceTotals(this.lines(), this.form.vatRate);
    }
}
