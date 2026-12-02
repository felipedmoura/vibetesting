import type { ShellMethod, ShellParams, ShellResult } from '@vibetesting/contracts';

/**
 * Requests from the engine to the desktop shell (see ADR 0004). Used for the
 * few things only the shell can do, such as reading a secret from the keychain.
 */
export interface ShellClient {
  request<M extends ShellMethod>(method: M, params: ShellParams<M>): Promise<ShellResult<M>>;
}

/** The shell did not answer, rejected the request or went away. */
export class ShellRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ShellRequestError';
  }
}

/** Stand-in when no shell is attached; every request fails. */
export const unavailableShell: ShellClient = {
  request: () => Promise.reject(new ShellRequestError('No desktop shell is attached')),
};
