import {Component, inject} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {HlmInputImports} from '@spartan-ng/helm/input';
import {HlmLabelImports} from '@spartan-ng/helm/label';
import {FieldError} from '../../../shared/ui/field-error/field-error';
import {OnboardingState} from '../onboarding.state';

/** Last step: the bank details printed under the total of every invoice */
@Component({
    selector: 'app-onboarding-bank',
    imports: [FormsModule, HlmInputImports, HlmLabelImports, FieldError],
    host: {class: 'contents'},
    templateUrl: './bank-step.html',
})
export class BankStep {
    protected readonly p = inject(OnboardingState);
}
