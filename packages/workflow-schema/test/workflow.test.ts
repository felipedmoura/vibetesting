import { describe, expect, it } from 'vitest';
import {
  StepType,
  WORKFLOW_SCHEMA_VERSION,
  WorkflowValidationKey,
  isFragileLocator,
  locatorCandidates,
  locatorFrom,
  parseWorkflow,
  stepSchema,
  stepVariableNames,
} from '../src/index.ts';

const uuid = (n: number) => `0b6f1a52-3c2d-4e8f-9a1b-${String(n).padStart(12, '0')}`;
const button = { strategy: 'role', value: 'button', name: 'Entrar' };

function workflow(steps: unknown[], overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: WORKFLOW_SCHEMA_VERSION,
    id: uuid(1),
    name: 'Login',
    environmentId: uuid(2),
    steps,
    ...overrides,
  };
}

describe('stepSchema', () => {
  it('accepts every step type', () => {
    const steps = [
      { id: uuid(10), type: 'navigate', url: '/login' },
      { id: uuid(11), type: 'click', target: button },
      { id: uuid(12), type: 'fill', target: button, value: { kind: 'text', text: 'ana' } },
      { id: uuid(13), type: 'select', target: button, option: { by: 'label', value: 'BR' } },
      { id: uuid(14), type: 'check', target: button, checked: true },
      { id: uuid(15), type: 'press', key: 'Enter' },
      { id: uuid(16), type: 'hover', target: button },
      { id: uuid(17), type: 'upload', target: button, files: ['C:\\tmp\\a.png'] },
      { id: uuid(18), type: 'drag', source: button, target: button },
      { id: uuid(19), type: 'waitFor', condition: { kind: 'delay', ms: 500 } },
      { id: uuid(20), type: 'switchTab', to: 'new' },
      { id: uuid(21), type: 'assert', check: { kind: 'url', contains: '/done' } },
    ];
    expect(steps.map((step) => stepSchema.parse(step).type).sort()).toEqual(
      Object.values(StepType).sort(),
    );
  });

  it('applies defaults', () => {
    const step = stepSchema.parse({ id: uuid(11), type: 'click', target: button });
    expect(step).toMatchObject({ enabled: true, button: 'left', doubleClick: false });
    expect(step.type === 'click' && step.target.fallbacks).toEqual([]);
  });

  it('rejects unknown fields and unknown step types', () => {
    expect(
      stepSchema.safeParse({ id: uuid(11), type: 'click', target: button, x: 1 }).success,
    ).toBe(false);
    expect(stepSchema.safeParse({ id: uuid(11), type: 'eval', code: '1' }).success).toBe(false);
  });

  it('only allows http(s) URLs or root-relative paths in navigate', () => {
    const navigate = (url: string) =>
      stepSchema.safeParse({ id: uuid(10), type: 'navigate', url }).success;
    expect(navigate('https://example.com/a')).toBe(true);
    expect(navigate('/a')).toBe(true);
    expect(navigate('javascript:alert(1)')).toBe(false);
    expect(navigate('//evil.example')).toBe(false);
    expect(navigate('file:///etc/passwd')).toBe(false);
  });

  it('keeps secrets out of text: fill takes a variable reference', () => {
    const fill = (value: unknown) =>
      stepSchema.safeParse({ id: uuid(12), type: 'fill', target: button, value }).success;
    expect(fill({ kind: 'variable', name: 'PASSWORD' })).toBe(true);
    expect(fill({ kind: 'variable', name: '1bad' })).toBe(false);
    expect(fill('plain string')).toBe(false);
  });

  it('allows an accessible name only for the role strategy', () => {
    const target = { strategy: 'css', value: '#a', name: 'x' };
    expect(stepSchema.safeParse({ id: uuid(11), type: 'click', target }).success).toBe(false);
  });

  it('flags css locators as fragile', () => {
    expect(isFragileLocator({ strategy: 'css', value: '#a' })).toBe(true);
    expect(isFragileLocator(button as never)).toBe(false);
  });
});

describe('parseWorkflow', () => {
  it('parses a valid workflow', () => {
    const result = parseWorkflow(workflow([{ id: uuid(10), type: 'navigate', url: '/' }]));
    expect(result.success).toBe(true);
  });

  it('rejects duplicate step ids with a translation key', () => {
    const step = { id: uuid(10), type: 'navigate', url: '/' };
    const result = parseWorkflow(workflow([step, step]));
    expect(result).toEqual({
      success: false,
      issues: [{ path: 'steps', key: WorkflowValidationKey.DuplicateStepId }],
    });
  });

  it('reports versions newer than supported instead of guessing', () => {
    const result = parseWorkflow(workflow([], { schemaVersion: WORKFLOW_SCHEMA_VERSION + 1 }));
    expect(result).toEqual({
      success: false,
      issues: [{ path: 'schemaVersion', key: WorkflowValidationKey.UnsupportedVersion }],
    });
  });

  it('maps untranslated issues to validation.invalid and reports the path', () => {
    const result = parseWorkflow(workflow([{ id: uuid(10), type: 'click' }]));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues.every(({ key }) => key.startsWith('validation.'))).toBe(true);
      expect(result.issues[0]?.path).toBe('steps.0.target');
    }
  });

  it('rejects non-object input', () => {
    expect(parseWorkflow(null).success).toBe(false);
    expect(parseWorkflow('x').success).toBe(false);
  });
});

describe('frames and tabs', () => {
  const click = (target: object) => ({ id: uuid(5), type: 'click', target });

  it('accepts a locator inside up to three iframes and rejects more', () => {
    const inside = { ...button, fallbacks: [], frames: ['iframe#pay'] };
    expect(stepSchema.safeParse(click(inside)).success).toBe(true);
    const tooDeep = { ...inside, frames: ['a', 'b', 'c', 'd'] };
    expect(stepSchema.safeParse(click(tooDeep)).success).toBe(false);
    expect(stepSchema.safeParse(click({ ...inside, frames: [''] })).success).toBe(false);
  });

  it('keeps the frames when candidates are reordered', () => {
    const locator = stepSchema.parse(
      click({
        ...button,
        frames: ['iframe#pay'],
        fallbacks: [{ strategy: 'text', value: 'Entrar' }],
      }),
    );
    if (locator.type !== 'click') throw new Error('expected a click');
    const candidates = locatorCandidates(locator.target);
    expect(candidates.map(({ strategy }) => strategy)).toEqual(['role', 'text']);
    const swapped = locatorFrom(locator.target, [...candidates].reverse());
    expect(swapped).toMatchObject({ strategy: 'text', frames: ['iframe#pay'] });
    expect(swapped.fallbacks).toHaveLength(1);
  });

  it('accepts switchTab to the new or the previous tab only', () => {
    expect(stepSchema.safeParse({ id: uuid(6), type: 'switchTab', to: 'new' }).success).toBe(true);
    const target = { strategy: 'text', value: 'Done' };
    const assertion = (check: unknown) =>
      stepSchema.safeParse({ id: uuid(7), type: 'assert', check }).success;
    expect(assertion({ kind: 'visible', target })).toBe(true);
    expect(
      assertion({
        kind: 'text',
        target,
        match: 'equals',
        expected: { kind: 'variable', name: 'NAME' },
      }),
    ).toBe(true);
    expect(assertion({ kind: 'count', target, comparison: 'atLeast', n: 2 })).toBe(true);
    expect(assertion({ kind: 'count', target, comparison: 'atLeast', n: -1 })).toBe(false);
    expect(assertion({ kind: 'noFailedRequests' })).toBe(true);
    expect(assertion({ kind: 'noFailedRequests', urlContains: '/api' })).toBe(true);
    expect(assertion({ kind: 'noFailedRequests', urlContains: '' })).toBe(false);
    expect(assertion({ kind: 'url', contains: '' })).toBe(false);
    expect(assertion({ kind: 'title', contains: 'Home', extra: 1 })).toBe(false);
    expect(assertion({ kind: 'script', code: 'x' })).toBe(false);
    expect(stepSchema.safeParse({ id: uuid(6), type: 'switchTab', to: 'previous' }).success).toBe(
      true,
    );
    expect(stepSchema.safeParse({ id: uuid(6), type: 'switchTab', to: 'other' }).success).toBe(
      false,
    );
  });
});

describe('stepVariableNames', () => {
  it('lists the variables a step reads, including those of assertions', () => {
    const target = { strategy: 'text', value: 'x', fallbacks: [] };
    const parse = (step: object) => stepSchema.parse({ id: uuid(9), ...step });
    expect(
      stepVariableNames(
        parse({ type: 'fill', target, value: { kind: 'variable', name: 'PASSWORD' } }),
      ),
    ).toEqual(['PASSWORD']);
    expect(
      stepVariableNames(
        parse({
          type: 'assert',
          check: { kind: 'value', target, expected: { kind: 'variable', name: 'EMAIL' } },
        }),
      ),
    ).toEqual(['EMAIL']);
    expect(stepVariableNames(parse({ type: 'navigate', url: '/' }))).toEqual([]);
    expect(
      stepVariableNames(parse({ type: 'assert', check: { kind: 'url', contains: '/' } })),
    ).toEqual([]);
  });
});
