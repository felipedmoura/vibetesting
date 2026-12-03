import { beforeAll, describe, expect, it } from 'vitest';
import type { RunResource } from '@vibetesting/contracts';
import type { Step } from '@vibetesting/workflow-schema';
import i18n from '../src/i18n/index.ts';
import { buildRunReport, escapeHtml } from '../src/lib/run-report.ts';

beforeAll(() => i18n.changeLanguage('en'));

const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, { ...options });

const steps = [
  { id: 's1', type: 'navigate', url: '/<script>alert(1)</script>', enabled: true },
  {
    id: 's2',
    type: 'assert',
    enabled: true,
    check: { kind: 'url', contains: '/done' },
  },
] as Step[];

const run = {
  id: 'run-1234567890',
  workflowId: 'w1',
  version: 3,
  status: 'failed',
  startedAt: '2026-01-02T10:00:00.000Z',
  finishedAt: '2026-01-02T10:00:05.000Z',
  steps: [
    {
      stepId: 's1',
      position: 0,
      status: 'passed',
      errorKey: null,
      detail: null,
      hasEvidence: false,
      usedFallback: false,
    },
    {
      stepId: 's2',
      position: 1,
      status: 'failed',
      errorKey: 'errors.run.assertion_failed',
      detail: { expected: 'URL contains /done', actual: 'http://x/<b>' },
      hasEvidence: true,
      usedFallback: false,
    },
  ],
} as unknown as RunResource;

const build = (overrides = {}) =>
  buildRunReport({
    t,
    language: 'en',
    workflowName: 'Login <flow>',
    environmentName: 'Staging',
    run,
    steps,
    requests: [
      {
        method: 'GET',
        url: 'http://x/ok',
        resourceType: 'fetch',
        status: 200,
        durationMs: 4,
        failed: false,
      },
      {
        method: 'POST',
        url: 'http://x/bad?a=<1>',
        resourceType: 'fetch',
        status: 500,
        durationMs: 9,
        failed: true,
      },
    ],
    droppedRequests: 0,
    screenshots: new Map([['s2', 'data:image/jpeg;base64,AAAA']]),
    ...overrides,
  });

describe('run report', () => {
  it('describes the run, the steps, the failure and the network', () => {
    const html = build();
    expect(html).toContain('Login &lt;flow&gt;');
    expect(html).toContain('Failed');
    expect(html).toContain('Expected URL contains /done; found http://x/&lt;b&gt;.');
    expect(html).toContain('data:image/jpeg;base64,AAAA');
    expect(html).toContain('2 requests, 1 failed.');
    // Failed requests come first.
    expect(html.indexOf('/bad')).toBeLessThan(html.indexOf('/ok'));
  });

  it('escapes everything that came from the user or the page and loads nothing external', () => {
    const html = build();
    expect(html).not.toContain('<script');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toMatch(/(src|href)="https?:/);
    expect(html).not.toContain('<link');
  });

  it('is written in the language of the app', async () => {
    await i18n.changeLanguage('pt');
    const html = build({ language: 'pt' });
    await i18n.changeLanguage('en');
    expect(html).toContain('lang="pt"');
    expect(html).toContain('Passos');
  });

  it('escapes quotes for attributes', () => {
    expect(escapeHtml('"a" & \'b\'')).toBe('&quot;a&quot; &amp; &#39;b&#39;');
  });
});
