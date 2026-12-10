import {z} from 'zod';
import {isoDate} from '../../core/validation.ts';

const ratePeriodSchema = z.object({
    from: isoDate,
    rates: z.object({
        social: z.number().min(0).max(1),
        vl: z.number().min(0).max(1),
    }),
    versementLiberatoire: z.boolean(),
    incomeTaxRate: z.number().min(0).max(1),
    declarationFrequency: z.enum(['monthly', 'quarterly']),
    cfeAmount: z.number().int().min(0),
    caCeiling: z.number().int().min(0),
    tvaThreshold: z.number().int().min(0),
});

/** "now": from January 1 of the current year (a correction); "next-year": a change asked to URSSAF */
export const declarationFrequencySchema = z.object({
    frequency: z.enum(['monthly', 'quarterly']),
    from: z.enum(['now', 'next-year']),
});

export const taxSettingsSchema = z.object({
    activity: z.enum(['bnc', 'bnc_cipav', 'bic_services', 'bic_vente']),
    activityStart: isoDate,
    cfeExemptFirstYear: z.boolean(),
    periods: z
        .array(ratePeriodSchema)
        .min(1, 'Au moins une période de taux est requise')
        .max(100)
        .refine((ps) => new Set(ps.map((p) => p.from)).size === ps.length, 'Deux périodes ont la même date d’effet'),
    // Left out by a client that does not know the option: the deadlines it already showed stay
    autoDeadlines: z.boolean().default(true),
});
