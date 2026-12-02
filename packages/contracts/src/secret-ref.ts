/**
 * Opaque keychain reference for a secret variable. The desktop shell accepts
 * only references matching this format (mirrored in src-tauri/src/secrets.rs).
 */
export const SECRET_REF_PREFIX = 'vt-secret-';

const secretRefPattern =
  /^vt-secret-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isSecretRef(value: string): boolean {
  return secretRefPattern.test(value);
}

export function buildSecretRef(uuid: string): string {
  return `${SECRET_REF_PREFIX}${uuid.toLowerCase()}`;
}
