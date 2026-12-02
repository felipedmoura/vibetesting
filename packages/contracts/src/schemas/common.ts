import { z } from 'zod';

/**
 * Validation messages are translation keys (`validation.*`). The engine maps
 * any issue without such a key to `validation.invalid`.
 */
export const ValidationKey = {
  Required: 'validation.required',
  TooLong: 'validation.too_long',
  TooMany: 'validation.too_many',
  InvalidId: 'validation.invalid_id',
  InvalidUrl: 'validation.invalid_url',
  InvalidDomain: 'validation.invalid_domain',
  InvalidVariableName: 'validation.invalid_variable_name',
  SecretValueNotAllowed: 'validation.secret_value_not_allowed',
  Invalid: 'validation.invalid',
} as const;

export type ValidationKey = (typeof ValidationKey)[keyof typeof ValidationKey];

export const idSchema = z.uuid(ValidationKey.InvalidId);

export const nameSchema = z
  .string(ValidationKey.Required)
  .trim()
  .min(1, ValidationKey.Required)
  .max(120, ValidationKey.TooLong);

export const descriptionSchema = z.string().trim().max(2000, ValidationKey.TooLong);

export const emptyParamsSchema = z.strictObject({});

export const byIdSchema = z.strictObject({ id: idSchema });

export type ByIdData = z.infer<typeof byIdSchema>;
