import {Component, computed, inject, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {NgIcon, provideIcons} from '@ng-icons/core';
import {lucideArrowLeft, lucideArrowRight} from '@ng-icons/lucide';
import {toast} from '@spartan-ng/brain/sonner';
import {HlmButtonImports} from '@spartan-ng/helm/button';
import {Auth} from '../../core/auth/auth.service';
import {errorMessage} from '../../core/http/error-message';
import {NavigationService} from '../../core/navigation/navigation.service';
import {BrandPattern} from '../../shared/ui/brand-pattern/brand-pattern';
import {Logo} from '../../shared/ui/logo/logo';
import {Spinner} from '../../shared/ui/spinner/spinner';
import {TaxSettingsApi} from '../settings/tax-settings.api';
import {OnboardingApi} from './onboarding.api';
import {OnboardingState, type FieldErrors} from './onboarding.state';
import {addressError, bicError, emailError, ibanError, siretError} from './onboarding.validation';
import {ActivityStep} from './steps/activity-step';
import {BankStep} from './steps/bank-step';
import {CompanyStep} from './steps/company-step';

type Step = 'company' | 'activity' | 'bank';

const STEPS: {id: Step; title: string; subtitle: string}[] = [
    {
        id: 'company',
        title: 'Ton entreprise',
        subtitle: 'Ces informations figurent en tête de chacune de tes factures.',
    },
    {
        id: 'activity',
        title: 'Ton activité',
        subtitle: 'Pour estimer tes cotisations, ton impôt et ce qu’il te reste.',
    },
    {
        id: 'bank',
        title: 'Être payé',
        subtitle: 'Tes coordonnées bancaires figurent sous le total de chaque facture, pour être payé par virement.',
    },
];

/**
 * First-run setup of a new account, required before the app: the business and bank details for the invoices and the
 * activity for the estimates. Sent once; afterwards everything is
 * edited in the settings. The steps (steps/) read and write the answers in OnboardingState.
 */
@Component({
    selector: 'app-onboarding',
    imports: [FormsModule, NgIcon, HlmButtonImports, BrandPattern, Logo, Spinner, CompanyStep, ActivityStep, BankStep],
    providers: [provideIcons({lucideArrowLeft, lucideArrowRight}), OnboardingState],
    templateUrl: './onboarding.page.html',
})
export class OnboardingPage {
    private readonly api = inject(OnboardingApi);
    private readonly auth = inject(Auth);
    private readonly state = inject(OnboardingState);
    private readonly nav = inject(NavigationService);

    protected readonly steps = STEPS;
    protected readonly index = signal(0);
    protected readonly step = computed(() => STEPS[this.index()]);
    /** Server or loading error, shown under the form */
    protected readonly error = signal('');
    protected readonly saving = signal(false);

    constructor() {
        inject(TaxSettingsApi)
            .defaults()
            .then((list) => this.state.activities.set(list))
            .catch((err: unknown) => this.error.set(errorMessage(err)));
    }

    /** Problems of the current step's fields, in display order */
    private check(): FieldErrors {
        const {company: c, tax} = this.state;
        const all: FieldErrors = {};
        switch (this.step().id) {
            case 'company':
                if (!c.name.trim())
                    all.name = 'Indique le nom de ton entreprise, ou tes prénom et nom si tu es en nom propre.';
                if (!c.legal.trim())
                    all.legal = 'Indique ta forme juridique (par exemple « Entrepreneur individuel »).';
                all.siret = siretError(c.siret);
                all.address = addressError(c.address);
                all.email = emailError(c.email);
                break;
            case 'activity':
                if (!tax.activityStart) all.start = 'Indique la date de début de ton activité (jj/mm/aaaa).';
                break;
            case 'bank':
                // Printed under the total of every invoice, for payment by transfer
                if (!c.accountHolder.trim())
                    all.holder = 'Indique le titulaire du compte, tel qu’il figure sur ton relevé d’identité bancaire.';
                all.iban = c.iban.trim() ? ibanError(c.iban) : 'Indique ton IBAN.';
                all.bic = bicError(c.bic);
                if (!c.bank.trim()) all.bank = 'Indique le nom de ta banque.';
                break;
        }
        return Object.fromEntries(Object.entries(all).filter(([, e]) => e)) as FieldErrors;
    }

    back() {
        this.error.set('');
        this.state.errors.set({});
        this.index.update((i) => Math.max(0, i - 1));
    }

    async next() {
        this.error.set('');
        const errors = this.check();
        this.state.errors.set(errors);
        const first = Object.keys(errors)[0];
        if (first) {
            // Straight to the first field to fix (screen readers then read its message)
            document.getElementById(`ob-${first}`)?.focus();
            return;
        }
        if (this.index() < STEPS.length - 1) {
            this.index.update((i) => i + 1);
            // Usually the business itself, for a sole trader: offered, still editable
            const c = this.state.company;
            if (this.step().id === 'bank' && !c.accountHolder) c.accountHolder = c.name;
            return;
        }
        await this.finish();
    }

    private async finish() {
        const {company, tax} = this.state;
        this.saving.set(true);
        try {
            await this.api.complete({company, tax});
            await this.auth.refresh();
            void this.auth.loadAccount(true);
            toast.success('Bienvenue sur Invoom');
            await this.nav.navigateByUrl('/');
        } catch (err) {
            this.error.set(errorMessage(err));
        } finally {
            this.saving.set(false);
        }
    }

    async logout() {
        await this.auth.logout();
        await this.nav.navigateByUrl('/login');
    }
}
