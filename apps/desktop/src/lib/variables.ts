import { RpcMethod, type EnvironmentResource } from '@vibetesting/contracts';
import type { Locator } from '@vibetesting/workflow-schema';
import { engineRequest } from './engine-client.ts';
import { storeSecret } from './secrets.ts';

/**
 * Creates or updates an environment variable. Plain values are stored by the
 * engine. For a secret the engine only registers the name and returns a
 * keychain reference; the value is written to the OS keychain directly by the
 * shell and never passes through the engine, SQLite or logs.
 */
export async function saveEnvironmentVariable(
  environmentId: string,
  name: string,
  isSecret: boolean,
  value: string,
): Promise<EnvironmentResource> {
  const updated = await engineRequest(RpcMethod.EnvironmentVariablesSet, {
    environmentId,
    name,
    isSecret,
    value: isSecret ? null : value,
  });
  const secretRef = updated.variables.find((variable) => variable.name === name.trim())?.secretRef;
  if (isSecret && secretRef) {
    await storeSecret(secretRef, value);
  }
  return updated;
}

/** `Seu e-mail` becomes `SEU_E_MAIL`: a valid variable name from free text. */
export function variableNameFrom(text: string): string {
  const name = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase()
    .slice(0, 64);
  if (name === '') return 'VALUE';
  return /^[A-Z]/.test(name) ? name : `FIELD_${name}`.slice(0, 64);
}

/** A starting name for a variable that will feed the control found by `locator`. */
export function variableNameForLocator(locator: Locator): string {
  return variableNameFrom(locator.name ?? locator.value);
}

/** Names that suggest a value which should not be stored in plain text. */
export function looksSecret(name: string): boolean {
  return /pass|senha|secret|token|key|pwd/i.test(name);
}
