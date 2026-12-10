import {Hono} from 'hono';
import type {Deps} from '../../core/deps.ts';
import {
    ACTIVITY_LABELS,
    defaultCeilings,
    defaultRates,
    sortPeriods,
    withDeclarationFrequency,
    type Activity,
} from '../fiscal/index.ts';
import {parseJson} from '../../core/http.ts';
import {getTaxSettings, putSetting} from './settings.store.ts';
import {declarationFrequencySchema, taxSettingsSchema} from './tax-settings.schema.ts';

export const settingsRoutes = (deps: Deps) =>
    new Hono()
        .get('/tax', async (c) => c.json(await getTaxSettings(deps)))
        .put('/tax', async (c) => {
            const parsed = await parseJson(c, taxSettingsSchema);
            const body = {...parsed, periods: sortPeriods(parsed.periods)};
            await putSetting(deps, 'tax', body);
            return c.json(body);
        })
        .put('/tax/declaration-frequency', async (c) => {
            const {frequency, from} = await parseJson(c, declarationFrequencySchema);
            const year = new Date().getUTCFullYear() + (from === 'next-year' ? 1 : 0);
            const body = withDeclarationFrequency(await getTaxSettings(deps), frequency, year);
            await putSetting(deps, 'tax', body);
            return c.json(body);
        })
        .get('/tax/defaults', (c) => {
            const activities = Object.keys(ACTIVITY_LABELS) as Activity[];
            return c.json(
                activities.map((a) => ({
                    activity: a,
                    label: ACTIVITY_LABELS[a],
                    rates: defaultRates(a),
                    ...defaultCeilings(a),
                })),
            );
        });
