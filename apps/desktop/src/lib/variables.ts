import { RpcMethod, type EnvironmentResource } from '@vibetesting/contracts';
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
