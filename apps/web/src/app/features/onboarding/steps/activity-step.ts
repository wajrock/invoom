import {Component, inject} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {HlmLabelImports} from '@spartan-ng/helm/label';
import {HlmSwitchImports} from '@spartan-ng/helm/switch';
import {DateInput} from '../../../shared/ui/date-input/date-input';
import {FieldError} from '../../../shared/ui/field-error/field-error';
import {OnboardingState} from '../onboarding.state';

/** Second step: the micro-entreprise activity, which sets the standard rates, and the start date */
@Component({
    selector: 'app-onboarding-activity',
    imports: [FormsModule, HlmLabelImports, HlmSwitchImports, DateInput, FieldError],
    host: {class: 'contents'},
    templateUrl: './activity-step.html',
})
export class ActivityStep {
    protected readonly p = inject(OnboardingState);
}
