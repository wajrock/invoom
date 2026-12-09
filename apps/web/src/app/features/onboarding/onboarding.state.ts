import {inject, Injectable, signal} from '@angular/core';
import {Auth} from '../../core/auth/auth.service';
import type {Activity, ActivityDefaults, DeclarationFrequency} from '../settings/tax-settings.models';
import {formatSiret, siretError} from './onboarding.validation';

export type Field = 'name' | 'legal' | 'siret' | 'address' | 'email' | 'start' | 'holder' | 'iban' | 'bic' | 'bank';
export type FieldErrors = Partial<Record<Field, string>>;

/** Answers of the first-run setup, shared by the page and its steps (provided by the page) */
@Injectable()
export class OnboardingState {
    readonly company = {
        name: '',
        // The usual legal form of a sole trader
        legal: 'Entrepreneur individuel',
        siret: '',
        address: '',
        email: inject(Auth).email() ?? '',
        phone: '',
        iban: '',
        bic: '',
        bank: '',
        accountHolder: '',
    };
    readonly tax = {
        activity: 'bnc' as Activity,
        activityStart: `${new Date().getUTCFullYear()}-01-01`,
        versementLiberatoire: false,
        declarationFrequency: 'quarterly' as DeclarationFrequency,
    };
    /** Activities and their standard rates */
    readonly activities = signal<ActivityDefaults[]>([]);
    /** Shown under each field once the user tried to continue; cleared as they edit it */
    readonly errors = signal<FieldErrors>({});

    /** The user is fixing this field: its message goes away; the SIRET is checked as it is typed */
    edited(field: Field, value = '') {
        if (field === 'siret') {
            // Runs before ngModel writes the value: the new one comes as the event
            const error = value.trim() ? siretError(value) : '';
            this.errors.update((all) => {
                const rest = Object.fromEntries(Object.entries(all).filter(([k]) => k !== 'siret')) as FieldErrors;
                return error ? {...rest, siret: error} : rest;
            });
            return;
        }
        if (!this.errors()[field]) return;
        this.errors.update((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== field)));
    }

    tidySiret() {
        this.company.siret = formatSiret(this.company.siret);
    }
}
