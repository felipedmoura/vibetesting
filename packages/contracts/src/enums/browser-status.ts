/** Lifecycle of the managed Chromium browser. */
export const BrowserStatus = {
  NotInstalled: 'not_installed',
  Installing: 'installing',
  Idle: 'idle',
  Launching: 'launching',
  Running: 'running',
} as const;

export type BrowserStatus = (typeof BrowserStatus)[keyof typeof BrowserStatus];

export function browserStatusLabel(status: BrowserStatus): string {
  return `browser.status.${status}`;
}
