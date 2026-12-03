import {
  StepType,
  locatorCandidates,
  stepVariableNames,
  type AssertCheck,
  type Locator,
  type LocatorCandidate,
  type Step,
  type ValueSource,
  type Workflow,
} from '@vibetesting/workflow-schema';

export interface PlaywrightExportInput {
  workflow: Workflow;
  /** Used as the default `BASE_URL`; never a secret. */
  baseUrl: string;
  /** Optional table of values; the generated file runs the test once per row. */
  dataset?: { columns: readonly string[]; rows: readonly (readonly string[])[] };
}

const str = (value: string): string => JSON.stringify(value);

function candidateCode(scope: string, candidate: LocatorCandidate): string {
  switch (candidate.strategy) {
    case 'role':
      return candidate.name === undefined
        ? `${scope}.getByRole(${str(candidate.value)})`
        : `${scope}.getByRole(${str(candidate.value)}, { name: ${str(candidate.name)}, exact: true })`;
    case 'label':
      return `${scope}.getByLabel(${str(candidate.value)}, { exact: true })`;
    case 'text':
      return `${scope}.getByText(${str(candidate.value)}, { exact: true })`;
    case 'testId':
      return `${scope}.getByTestId(${str(candidate.value)})`;
    case 'css':
      return `${scope}.locator(${str(candidate.value)})`;
  }
}

/** The preferred candidate, inside the iframes the target names. */
function locatorCode(target: Locator): string {
  const scope = (target.frames ?? []).reduce(
    (inside, selector) => `${inside}.frameLocator(${str(selector)})`,
    'page',
  );
  const [preferred] = locatorCandidates(target);
  return candidateCode(scope, preferred as LocatorCandidate);
}

/** A variable becomes a column of the row when a dataset provides it, else an environment variable. */
function valueCode(value: ValueSource, columns: ReadonlySet<string>): string {
  if (value.kind === 'text') return str(value.text);
  return columns.has(value.name) ? `row[${str(value.name)}]` : `env(${str(value.name)})`;
}

function assertCode(check: AssertCheck, columns: ReadonlySet<string>): string[] {
  switch (check.kind) {
    case 'visible':
      return [`await expect(${locatorCode(check.target)}).toBeVisible();`];
    case 'hidden':
      return [`await expect(${locatorCode(check.target)}).toBeHidden();`];
    case 'text': {
      const expected = valueCode(check.expected, columns);
      return [
        check.match === 'contains'
          ? `await expect(${locatorCode(check.target)}).toContainText(${expected});`
          : `await expect(${locatorCode(check.target)}).toHaveText(${expected});`,
      ];
    }
    case 'value':
      return [
        `await expect(${locatorCode(check.target)}).toHaveValue(${valueCode(check.expected, columns)});`,
      ];
    case 'count':
      return check.comparison === 'equals'
        ? [`await expect(${locatorCode(check.target)}).toHaveCount(${check.n});`]
        : [
            `await expect.poll(() => ${locatorCode(check.target)}.count()).toBeGreaterThanOrEqual(${check.n});`,
          ];
    case 'url':
      return [`await expect.poll(() => page.url()).toContain(${str(check.contains)});`];
    case 'title':
      return [`await expect.poll(() => page.title()).toContain(${str(check.contains)});`];
    case 'noFailedRequests':
      return [
        check.urlContains === undefined
          ? 'expect(failedRequests).toEqual([]);'
          : `expect(failedRequests.filter((url) => url.includes(${str(check.urlContains)}))).toEqual([]);`,
      ];
  }
}

function stepCode(step: Step, columns: ReadonlySet<string>): string[] {
  switch (step.type) {
    case StepType.Navigate:
      return [
        step.url.startsWith('/')
          ? `await page.goto(new URL(${str(step.url)}, BASE_URL).href);`
          : `await page.goto(${str(step.url)});`,
      ];
    case StepType.Click: {
      const options = step.button === 'left' ? '' : `{ button: ${str(step.button)} }`;
      return [
        `await ${locatorCode(step.target)}.${step.doubleClick ? 'dblclick' : 'click'}(${options});`,
      ];
    }
    case StepType.Fill:
      return [`await ${locatorCode(step.target)}.fill(${valueCode(step.value, columns)});`];
    case StepType.Select:
      return [
        `await ${locatorCode(step.target)}.selectOption({ ${step.option.by}: ${str(step.option.value)} });`,
      ];
    case StepType.Check:
      return [`await ${locatorCode(step.target)}.setChecked(${step.checked});`];
    case StepType.Press:
      return [
        step.target
          ? `await ${locatorCode(step.target)}.press(${str(step.key)});`
          : `await page.keyboard.press(${str(step.key)});`,
      ];
    case StepType.Hover:
      return [`await ${locatorCode(step.target)}.hover();`];
    case StepType.Upload:
      return [
        `await ${locatorCode(step.target)}.setInputFiles([${step.files.map(str).join(', ')}]);`,
      ];
    case StepType.Drag:
      return [`await ${locatorCode(step.source)}.dragTo(${locatorCode(step.target)});`];
    case StepType.WaitFor: {
      const { condition } = step;
      switch (condition.kind) {
        case 'visible':
          return [`await ${locatorCode(condition.target)}.waitFor({ state: 'visible' });`];
        case 'hidden':
          return [`await ${locatorCode(condition.target)}.waitFor({ state: 'hidden' });`];
        case 'url':
          return [`await page.waitForURL((url) => url.href.includes(${str(condition.contains)}));`];
        case 'delay':
          return [`await page.waitForTimeout(${condition.ms});`];
      }
      return [];
    }
    case StepType.SwitchTab:
      return step.to === 'new'
        ? ['tabs.push(page);', 'page = await nextPage();']
        : ['page = tabs.pop() ?? page;'];
    case StepType.Assert:
      return assertCode(step.check, columns);
  }
}

/** Environment variables the generated test reads (those a dataset does not provide). */
export function playwrightEnvironmentVariables(input: PlaywrightExportInput): string[] {
  const columns = new Set(input.dataset?.columns ?? []);
  const names = new Set<string>();
  for (const step of input.workflow.steps) {
    if (!step.enabled) continue;
    for (const name of stepVariableNames(step)) if (!columns.has(name)) names.add(name);
  }
  return [...names].sort();
}

/**
 * A standalone `@playwright/test` spec for a workflow. Locators use each
 * target's preferred candidate (the fallbacks the app tries on replay are not
 * exported). Secrets are never written: variables are read from the environment.
 */
export function exportPlaywrightTest(input: PlaywrightExportInput): string {
  const { workflow, baseUrl } = input;
  const dataset = input.dataset && input.dataset.columns.length > 0 ? input.dataset : undefined;
  const columns = new Set(dataset?.columns ?? []);
  const required = playwrightEnvironmentVariables(input);
  const lines: string[] = [];

  lines.push(
    `// Generated by VibeTesting from the workflow ${str(workflow.name)}.`,
    '// Run: npm i -D @playwright/test && npx playwright install chromium && npx playwright test',
    `// BASE_URL defaults to ${baseUrl}.${required.length > 0 ? ` Set before running: ${required.join(', ')}.` : ''}`,
    "import { expect, test } from '@playwright/test';",
    '',
    `const BASE_URL = process.env.BASE_URL ?? ${str(baseUrl)};`,
    '',
    'function env(name: string): string {',
    '  const value = process.env[name];',
    '  if (value === undefined) throw new Error(`Set the environment variable ${name}`);',
    '  return value;',
    '}',
    '',
  );

  const indent = dataset ? '    ' : '  ';
  if (dataset) {
    lines.push(
      `const rows: Record<string, string>[] = ${JSON.stringify(
        dataset.rows.map((cells) =>
          Object.fromEntries(dataset.columns.map((name, index) => [name, cells[index] ?? ''])),
        ),
        null,
        2,
      )};`,
      '',
      'rows.forEach((row, index) => {',
      `  test(\`${workflow.name.replace(/[`\\$]/g, '\\$&')} (row \${index + 1})\`, async ({ context, page: first }) => {`,
    );
  } else {
    lines.push(`test(${str(workflow.name)}, async ({ context, page: first }) => {`);
  }

  const body: string[] = [
    'let page = first;',
    'const tabs: (typeof first)[] = [];',
    'const opened: (typeof first)[] = [];',
    "context.on('page', (created) => opened.push(created));",
    'const failedRequests: string[] = [];',
    "context.on('requestfailed', (request) => failedRequests.push(request.url()));",
    "context.on('response', (response) => {",
    '  if (response.status() >= 400) failedRequests.push(response.url());',
    '});',
    'const nextPage = async () => {',
    '  await expect.poll(() => opened.length).toBeGreaterThan(0);',
    '  return opened.shift() ?? page;',
    '};',
    '',
  ];
  workflow.steps.forEach((step, index) => {
    const title = step.label ? ` ${step.label}` : '';
    body.push(
      `// Step ${index + 1} (${step.type})${title}${step.enabled ? '' : ': disabled in the workflow'}`,
    );
    if (!step.enabled) return;
    body.push(...stepCode(step, columns));
  });

  for (const line of body) lines.push(line === '' ? '' : `${indent}${line}`);
  lines.push(dataset ? '  });' : '});');
  if (dataset) lines.push('});');
  lines.push('');
  return lines.join('\n');
}
