import { z } from 'zod';
import { type Locale, locales } from '../enums/locale.ts';
import { ValidationKey } from './common.ts';

export const updateSettingsDataSchema = z.strictObject({
  locale: z.enum(locales, ValidationKey.Invalid).optional(),
});

export type UpdateSettingsData = z.infer<typeof updateSettingsDataSchema>;

export interface SettingsResource {
  locale: Locale;
}
