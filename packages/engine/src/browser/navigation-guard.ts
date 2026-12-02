import type { BrowserContext, Request } from 'playwright-core';

/**
 * Hosts a session may navigate to: the environment's base URL host plus its
 * allowed domain patterns (`*.example.com` matches any subdomain).
 */
export function buildAllowedHostPatterns(baseUrl: string, allowedDomains: string[]): string[] {
  return [new URL(baseUrl).hostname.toLowerCase(), ...allowedDomains];
}

/** Whether an environment lets a session open `host` (always true when unrestricted). */
export function isNavigationAllowed(
  environment: { baseUrl: string; allowedDomains: string[]; restrictNavigation: boolean },
  host: string,
): boolean {
  return (
    !environment.restrictNavigation ||
    isHostAllowed(host, buildAllowedHostPatterns(environment.baseUrl, environment.allowedDomains))
  );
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
 * A navigation request of the page itself (not of an iframe). The first request of a
 * freshly opened tab has no frame yet; that is always a top-level navigation.
 */
function isTopLevel(request: Request): boolean {
  try {
    return request.frame().parentFrame() === null;
  } catch {
    return true;
  }
}

/**
 * Blocks top-level navigations to hosts `isAllowed` rejects, in every page
 * of the context. `isAllowed` is asked on every navigation, so changes to the
 * environment apply without reopening the browser. Sub-resources (CDNs, fonts, APIs) are not restricted, so the
 * application under test keeps working while the session cannot wander off.
 */
export async function installNavigationGuard(
  context: BrowserContext,
  isAllowed: (host: string) => boolean,
  onBlocked: (host: string) => void,
): Promise<void> {
  await context.route('**/*', async (route) => {
    const request = route.request();
    if (request.isNavigationRequest() && isTopLevel(request)) {
      const host = new URL(request.url()).hostname;
      if (!isAllowed(host)) {
        onBlocked(host);
        await route.abort('blockedbyclient');
        return;
      }
    }
    await route.fallback();
  });
}
