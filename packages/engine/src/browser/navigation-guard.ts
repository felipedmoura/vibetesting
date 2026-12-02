import type { BrowserContext } from 'playwright-core';

/**
 * Hosts a session may navigate to: the environment's base URL host plus its
 * allowed domain patterns (`*.example.com` matches any subdomain).
 */
export function buildAllowedHostPatterns(baseUrl: string, allowedDomains: string[]): string[] {
  return [new URL(baseUrl).hostname.toLowerCase(), ...allowedDomains];
}

export function isHostAllowed(host: string, patterns: string[]): boolean {
  const normalized = host.toLowerCase();
  return patterns.some((pattern) =>
    pattern.startsWith('*.')
      ? normalized.endsWith(pattern.slice(1)) && normalized.length > pattern.length - 1
      : normalized === pattern,
  );
}

/**
 * Blocks top-level navigations to hosts outside the allowlist, in every page
 * of the context. Sub-resources (CDNs, fonts, APIs) are not restricted, so the
 * application under test keeps working while the session cannot wander off.
 */
export async function installNavigationGuard(
  context: BrowserContext,
  patterns: string[],
  onBlocked: (host: string) => void,
): Promise<void> {
  await context.route('**/*', async (route) => {
    const request = route.request();
    if (request.isNavigationRequest() && request.frame().parentFrame() === null) {
      const host = new URL(request.url()).hostname;
      if (!isHostAllowed(host, patterns)) {
        onBlocked(host);
        await route.abort('blockedbyclient');
        return;
      }
    }
    await route.fallback();
  });
}
