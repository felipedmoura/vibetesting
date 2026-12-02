import { describe, expect, it } from 'vitest';
import { parseInstallProgress } from '../src/browser/browser-installer.ts';
import { buildAllowedHostPatterns, isHostAllowed } from '../src/browser/navigation-guard.ts';

describe('navigation allowlist', () => {
  const patterns = buildAllowedHostPatterns('https://Staging.Example.com/app', [
    '*.auth.example.com',
  ]);

  it('allows the base host and wildcard subdomains', () => {
    expect(isHostAllowed('staging.example.com', patterns)).toBe(true);
    expect(isHostAllowed('login.auth.example.com', patterns)).toBe(true);
  });

  it('rejects other hosts, look-alikes and the bare wildcard parent', () => {
    expect(isHostAllowed('evil.com', patterns)).toBe(false);
    expect(isHostAllowed('staging.example.com.evil.com', patterns)).toBe(false);
    expect(isHostAllowed('xauth.example.com', patterns)).toBe(false);
    expect(isHostAllowed('auth.example.com', patterns)).toBe(false);
  });
});

describe('parseInstallProgress', () => {
  it('reads the last percentage of a chunk', () => {
    expect(parseInstallProgress('|■■   |  10% of 199.3 MiB\n|■■■■ |  20% of 199.3 MiB')).toBe(20);
    expect(parseInstallProgress('Downloading Chrome for Testing')).toBeNull();
  });
});
