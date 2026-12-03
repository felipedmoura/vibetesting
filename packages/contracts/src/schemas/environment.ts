import { z } from 'zod';
import { EnvironmentKind, environmentKinds } from '../enums/environment-kind.ts';
import { ValidationKey, idSchema, nameSchema } from './common.ts';

/** Hostname, optionally prefixed by `*.` to allow every subdomain. */
const domainPatternRegex =
  /^(\*\.)?([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;

export const baseUrlSchema = z
  .url({ protocol: /^https?$/, error: ValidationKey.InvalidUrl })
  .max(2048, ValidationKey.TooLong);

export const domainPatternSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(253, ValidationKey.TooLong)
  .regex(domainPatternRegex, ValidationKey.InvalidDomain);

export const allowedDomainsSchema = z.array(domainPatternSchema).max(50, ValidationKey.TooMany);

export const environmentKindSchema = z.enum(environmentKinds, ValidationKey.Invalid);

/** Fields of a new environment, shared by environment and project creation. */
export const environmentFieldsSchema = z.strictObject({
  name: nameSchema,
  kind: environmentKindSchema.default(EnvironmentKind.Staging),
  baseUrl: baseUrlSchema,
  allowedDomains: allowedDomainsSchema.default([]),
  /** Block navigation outside the base host and the allowed domains (default). */
  restrictNavigation: z.boolean().default(true),
});

export const createEnvironmentDataSchema = environmentFieldsSchema.extend({
  projectId: idSchema,
});

/** Partial update: an absent field is left unchanged. */
export const updateEnvironmentDataSchema = z.strictObject({
  id: idSchema,
  name: nameSchema.optional(),
  kind: environmentKindSchema.optional(),
  baseUrl: baseUrlSchema.optional(),
  allowedDomains: allowedDomainsSchema.optional(),
  restrictNavigation: z.boolean().optional(),
});

export const listEnvironmentsDataSchema = z.strictObject({ projectId: idSchema });

export const variableNameSchema = z
  .string(ValidationKey.Required)
  .trim()
  .min(1, ValidationKey.Required)
  .max(64, ValidationKey.TooLong)
  .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, ValidationKey.InvalidVariableName);

/**
 * Creates or updates a variable by name. Secret values never travel to the
 * engine: they are stored by the desktop shell in the OS keychain under the
 * returned `secretRef`, so `value` must be null when `isSecret` is true.
 */
export const setEnvironmentVariableDataSchema = z
  .strictObject({
    environmentId: idSchema,
    name: variableNameSchema,
    isSecret: z.boolean(),
    value: z.string().max(4096, ValidationKey.TooLong).nullable(),
  })
  .superRefine((data, context) => {
    if (data.isSecret && data.value !== null) {
      context.addIssue({
        code: 'custom',
        path: ['value'],
        message: ValidationKey.SecretValueNotAllowed,
      });
    }
    if (!data.isSecret && data.value === null) {
      context.addIssue({ code: 'custom', path: ['value'], message: ValidationKey.Required });
    }
  });

export type EnvironmentFieldsData = z.infer<typeof environmentFieldsSchema>;
export type CreateEnvironmentData = z.infer<typeof createEnvironmentDataSchema>;
export type UpdateEnvironmentData = z.infer<typeof updateEnvironmentDataSchema>;
export type ListEnvironmentsData = z.infer<typeof listEnvironmentsDataSchema>;
export type SetEnvironmentVariableData = z.infer<typeof setEnvironmentVariableDataSchema>;

/** Variable as exposed to the UI. `value` is always null for secrets. */
export interface EnvironmentVariableResource {
  id: string;
  name: string;
  isSecret: boolean;
  value: string | null;
  /** Keychain reference for secrets, null otherwise. */
  secretRef: string | null;
}

export interface EnvironmentResource {
  id: string;
  projectId: string;
  name: string;
  kind: EnvironmentKind;
  baseUrl: string;
  allowedDomains: string[];
  restrictNavigation: boolean;
  variables: EnvironmentVariableResource[];
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
