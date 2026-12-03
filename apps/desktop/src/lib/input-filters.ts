/**
 * Input masks and cleaners for the forms. They run as the user types (or on blur), so that
 * rubbish never reaches the engine; the engine still validates everything again.
 */

/** Limits shared with the engine's contract. */
export const Limits = {
  name: 120,
  description: 2000,
  url: 2048,
  variableName: 64,
  variableValue: 4096,
  model: 200,
  apiKey: 500,
  instruction: 4000,
  search: 100,
} as const;

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/g;

/** One line of text: no control characters or line breaks, no leading blanks, at most `max`. */
export function cleanLine(value: string, max: number = Limits.name): string {
  return value
    .replace(CONTROL, ' ')
    .replace(/^\s+/, '')
    .replace(/\s{2,}/g, ' ')
    .slice(0, max);
}

/** Free text: control characters (except line breaks and tabs) removed, at most `max`. */
export function cleanText(value: string, max: number = Limits.description): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, max);
}

/** Variable names are upper case with letters, digits and underscores, not starting with a digit. */
export function cleanVariableName(value: string): string {
  return value
    .toUpperCase()
    .replace(/[\s.-]+/g, '_')
    .replace(/[^A-Z0-9_]/g, '')
    .replace(/^[0-9]+/, '')
    .slice(0, Limits.variableName);
}

const LOCAL_HOST = /^(localhost|127(\.\d{1,3}){3}|0\.0\.0\.0|\[::1\])(?=[:/?#]|$)/i;

/**
 * Makes a typed address usable: trims it and adds the scheme that was left out (`http://` for
 * local addresses, `https://` for anything that looks like a host). Anything else is kept
 * as typed and left to the engine's validation.
 */
export function normalizeUrl(value: string): string {
  const text = value.replace(CONTROL, '').trim();
  if (text === '') return '';
  if (/^https?:\/\//i.test(text))
    return text.replace(/^(https?):\/\//i, (_, scheme: string) => `${scheme.toLowerCase()}://`);
  if (/\s/.test(text) || /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(text)) return text;
  const bare = text.replace(/^\/\//, '');
  if (LOCAL_HOST.test(bare)) return `http://${bare}`;
  if (/^[^\s/]+\.[^\s/]+/.test(bare) || /^[^\s/]+:\d+/.test(bare)) return `https://${bare}`;
  return text;
}

/**
 * A list of hostnames typed with any separator becomes one per line: lower case, without
 * scheme, path or port, without duplicates. A leading `*.` is kept.
 */
export function normalizeDomains(text: string): string {
  const seen = new Set<string>();
  for (const part of text.split(/[\s,;]+/)) {
    const host = part
      .toLowerCase()
      .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
      .replace(/[/?#].*$/, '')
      .replace(/:\d+$/, '')
      .replace(/\.+$/, '');
    if (host) seen.add(host);
  }
  return [...seen].join('\n');
}

/** API keys never contain blanks: pasted line breaks and spaces are dropped. */
export function cleanSecret(value: string): string {
  return value.replace(/\s+/g, '').slice(0, Limits.apiKey);
}
