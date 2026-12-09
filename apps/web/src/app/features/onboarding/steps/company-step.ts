import {Component, inject} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {NgIcon, provideIcons} from '@ng-icons/core';
import {lucideInfo} from '@ng-icons/lucide';
import {HlmInputImports} from '@spartan-ng/helm/input';
import {HlmLabelImports} from '@spartan-ng/helm/label';
import {HlmTextareaImports} from '@spartan-ng/helm/textarea';
import {HlmTooltipImports} from '@spartan-ng/helm/tooltip';
import {FieldError} from '../../../shared/ui/field-error/field-error';
import {OnboardingState} from '../onboarding.state';

/** First step: the business's identity, printed at the top of every invoice */
@Component({
    selector: 'app-onboarding-company',
    imports: [FormsModule, NgIcon, HlmInputImports, HlmLabelImports, HlmTextareaImports, HlmTooltipImports, FieldError],
    providers: [provideIcons({lucideInfo})],
    host: {class: 'contents'},
    templateUrl: './company-step.html',
})
export class CompanyStep {
    protected readonly p = inject(OnboardingState);
    protected readonly addressPlaceholder = 'Rue\nCode postal Ville';
}
