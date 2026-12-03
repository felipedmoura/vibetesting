import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Workflow } from '@vibetesting/workflow-schema';
import { exportPlaywrightTest, playwrightEnvironmentVariables } from '../src/index.ts';

const role = (value: string, name?: string) => ({
  strategy: 'role' as const,
  value,
  ...(name === undefined ? {} : { name }),
  fallbacks: [],
});
const id = () => randomUUID();

const workflow = {
  name: 'Sign in "fast"',
  environmentId: id(),
  steps: [
    { id: id(), enabled: true, type: 'navigate', url: '/login' },
    {
      id: id(),
      enabled: true,
      type: 'fill',
      target: role('textbox', 'Email'),
      value: { kind: 'variable', name: 'EMAIL' },
    },
    {
      id: id(),
      enabled: true,
      type: 'fill',
      target: { ...role('textbox', 'Password'), frames: ['#login'] },
      value: { kind: 'variable', name: 'PASSWORD' },
    },
    { id: id(), enabled: false, label: 'skipped', type: 'hover', target: role('link', 'Docs') },
    {
      id: id(),
      enabled: true,
      type: 'click',
      target: role('button', 'Sign in'),
      button: 'left',
      doubleClick: false,
    },
    { id: id(), enabled: true, type: 'waitFor', condition: { kind: 'url', contains: '/home' } },
    { id: id(), enabled: true, type: 'switchTab', to: 'new' },
    { id: id(), enabled: true, type: 'assert', check: { kind: 'title', contains: 'Home' } },
    {
      id: id(),
      enabled: true,
      type: 'assert',
      check: { kind: 'count', target: role('row'), comparison: 'atLeast', n: 2 },
    },
    { id: id(), enabled: true, type: 'assert', check: { kind: 'noFailedRequests' } },
  ],
} as unknown as Workflow;

describe('Playwright export', () => {
  it('writes a spec that reads variables from the environment and never a value', () => {
    const code = exportPlaywrightTest({ workflow, baseUrl: 'http://localhost:3000/' });
    expect(code).toContain('import { expect, test } from');
    expect(code).toContain('new URL("/login", BASE_URL)');
    expect(code).toContain('.fill(env("EMAIL"))');
    expect(code).toContain(
      'page.frameLocator("#login").getByRole("textbox", { name: "Password", exact: true })',
    );
    expect(code).toContain('// Step 4 (hover) skipped: disabled in the workflow');
    expect(code).not.toContain('Docs');
    expect(code).toContain('await page.waitForURL((url) => url.href.includes("/home"));');
    expect(code).toContain('page = await nextPage();');
    expect(code).toContain('expect(failedRequests).toEqual([]);');
    expect(code).toContain('test("Sign in \\"fast\\""');
    expect(playwrightEnvironmentVariables({ workflow, baseUrl: 'x' })).toEqual([
      'EMAIL',
      'PASSWORD',
    ]);
  });

  it('runs once per dataset row and takes those variables from the row', () => {
    const input = {
      workflow,
      baseUrl: 'http://localhost:3000/',
      dataset: { columns: ['EMAIL'], rows: [['a@x.com'], ['b@x.com']] },
    };
    const code = exportPlaywrightTest(input);
    expect(code).toContain('rows.forEach((row, index) => {');
    expect(code).toContain('.fill(row["EMAIL"])');
    expect(code).toContain('.fill(env("PASSWORD"))');
    expect(code).toContain('"a@x.com"');
    expect(playwrightEnvironmentVariables(input)).toEqual(['PASSWORD']);
  });
});
