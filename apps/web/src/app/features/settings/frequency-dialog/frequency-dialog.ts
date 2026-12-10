import {Component, inject, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {BrnDialogRef, injectBrnDialogContext} from '@spartan-ng/brain/dialog';
import {toast} from '@spartan-ng/brain/sonner';
import {HlmDialogImports, type HlmDialogService} from '@spartan-ng/helm/dialog';
import {HlmLabelImports} from '@spartan-ng/helm/label';
import {errorMessage} from '../../../core/http/error-message';
import {DialogFooter} from '../../../shared/ui/dialog-footer/dialog-footer';
import {drawerOptions} from '../../../shared/ui/drawer/drawer';
import {SegmentedControl, type SegmentOption} from '../../../shared/ui/segmented-control/segmented-control';
import {TaxSettingsApi, type FrequencyChange} from '../tax-settings.api';
import type {DeclarationFrequency, TaxSettings} from '../tax-settings.models';

export interface FrequencyDialogContext {
    year: number;
    /** Frequency of the current year, and of the next one (they differ when a change is planned) */
    current: DeclarationFrequency;
    next: DeclarationFrequency;
}

/** Opens the URSSAF frequency form; emits the saved settings. */
export function openFrequencyDialog(dialog: HlmDialogService, context: FrequencyDialogContext) {
    return dialog.open<TaxSettings | undefined, FrequencyDialogContext>(FrequencyDialog, drawerOptions(context))
        .closed$;
}

const FREQUENCIES: SegmentOption<DeclarationFrequency>[] = [
    {value: 'quarterly', label: 'Trimestrielle'},
    {value: 'monthly', label: 'Mensuelle'},
];

/** Monthly or quarterly declarations, from next January (the URSSAF rule) or from this year (a correction). */
@Component({
    selector: 'app-frequency-dialog',
    imports: [FormsModule, HlmDialogImports, HlmLabelImports, DialogFooter, SegmentedControl],
    host: {class: 'contents'},
    templateUrl: './frequency-dialog.html',
})
export class FrequencyDialog {
    private readonly api = inject(TaxSettingsApi);
    protected readonly ref = inject<BrnDialogRef<TaxSettings | undefined>>(BrnDialogRef);
    protected readonly ctx = injectBrnDialogContext<FrequencyDialogContext>();

    protected readonly frequencies = FREQUENCIES;
    protected readonly frequency = signal<DeclarationFrequency>(this.ctx.next === 'monthly' ? 'quarterly' : 'monthly');
    protected readonly from = signal<FrequencyChange['from']>('next-year');
    protected readonly saving = signal(false);

    protected label(f: DeclarationFrequency) {
        return f === 'monthly' ? 'mensuelle' : 'trimestrielle';
    }

    async save() {
        this.saving.set(true);
        try {
            const saved = await this.api.setDeclarationFrequency({frequency: this.frequency(), from: this.from()});
            toast.success('Fréquence des déclarations enregistrée');
            this.ref.close(saved);
        } catch (err) {
            toast.error(errorMessage(err));
        } finally {
            this.saving.set(false);
        }
    }
}
