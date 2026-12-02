import { z } from 'zod';
import { isSecretRef } from './secret-ref.ts';

/**
 * Requests the engine sends to the desktop shell (the reverse of `RpcMethod`).
 * The shell keeps a mirrored allowlist; a test guarantees both stay identical.
 * See docs/decisions/0004-engine-requests-secrets-from-shell.md.
 */
export const ShellMethod = {
  SecretsGet: 'secrets.get',
} as const;

export type ShellMethod = (typeof ShellMethod)[keyof typeof ShellMethod];

export const shellMethods: readonly ShellMethod[] = Object.values(ShellMethod);

/** Most references one `secrets.get` may ask for (mirrored in the shell). */
export const MAX_SECRET_REFS_PER_REQUEST = 50;

export const shellParamSchemas = {
  [ShellMethod.SecretsGet]: z.strictObject({
    refs: z.array(z.string().refine(isSecretRef)).min(1).max(MAX_SECRET_REFS_PER_REQUEST),
  }),
} as const satisfies Record<ShellMethod, z.ZodType>;

export interface ShellResults {
  /** A missing keychain entry is `null`, not an error. */
  [ShellMethod.SecretsGet]: { values: Record<string, string | null> };
}

export type ShellParams<M extends ShellMethod> = z.input<(typeof shellParamSchemas)[M]>;
export type ShellResult<M extends ShellMethod> = ShellResults[M];
