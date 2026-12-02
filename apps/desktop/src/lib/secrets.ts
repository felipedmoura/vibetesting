import { invoke } from '@tauri-apps/api/core';
import { toEngineRequestError } from './engine-client.ts';

/**
 * Secret values go straight from the form to the OS keychain through the
 * shell; they never pass through the engine, SQLite or logs.
 */
export async function storeSecret(secretRef: string, value: string): Promise<void> {
  try {
    await invoke('secret_store', { secretRef, value });
  } catch (error) {
    throw toEngineRequestError(error);
  }
}

export async function secretExists(secretRef: string): Promise<boolean> {
  try {
    return await invoke<boolean>('secret_exists', { secretRef });
  } catch (error) {
    throw toEngineRequestError(error);
  }
}
