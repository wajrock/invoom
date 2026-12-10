import {inject, Injectable} from '@angular/core';
import {ApiClient} from '../../core/http/api-client';
import type {ActivityDefaults, DeclarationFrequency, TaxSettings} from './tax-settings.models';

/** "now": from January 1 of this year (a correction); "next-year": a change asked to URSSAF */
export interface FrequencyChange {
    frequency: DeclarationFrequency;
    from: 'now' | 'next-year';
}

@Injectable({providedIn: 'root'})
export class TaxSettingsApi {
    private readonly api = inject(ApiClient);

    get() {
        return this.api.get<TaxSettings>('/api/settings/tax');
    }
    save(s: TaxSettings) {
        return this.api.put<TaxSettings>('/api/settings/tax', s);
    }
    setDeclarationFrequency(change: FrequencyChange) {
        return this.api.put<TaxSettings>('/api/settings/tax/declaration-frequency', change);
    }
    defaults() {
        return this.api.get<ActivityDefaults[]>('/api/settings/tax/defaults');
    }
}
