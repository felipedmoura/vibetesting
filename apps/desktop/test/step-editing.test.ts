import { describe, expect, it } from 'vitest';
import { StepType, type Locator, type Step } from '@vibetesting/workflow-schema';
import {
  candidatesOf,
  insertStepAfter,
  moveStep,
  moveStepTo,
  withCustomLocator,
  customLocatorProblem,
  newWaitStep,
  preferCandidate,
  removeStep,
  suggestVariables,
  applyVariable,
  withLocator,
} from '../src/lib/step-editing.ts';

const locator: Locator = {
  strategy: 'role',
  value: 'button',
  name: 'Save',
  fallbacks: [
    { strategy: 'text', value: 'Save' },
    { strategy: 'css', value: '#save' },
  ],
};

const click = (id: string, target: Locator = locator): Step => ({
  id,
  type: StepType.Click,
  enabled: true,
  button: 'left',
  doubleClick: false,
  target,
});

const ids = (steps: readonly Step[]) => steps.map((step) => step.id);

describe('drag and drop and custom locators', () => {
  const ids = (list: Step[]) => list.map(({ id }) => id);
  const mk = (id: string): Step => ({
    id,
    type: StepType.Navigate,
    enabled: true,
    url: '/' + id,
  });

  it('moves a step to a dropped position, forward and backward', () => {
    const steps = [mk('a'), mk('b'), mk('c'), mk('d')];
    expect(ids(moveStepTo(steps, 0, 2))).toEqual(['b', 'c', 'a', 'd']);
    expect(ids(moveStepTo(steps, 3, 1))).toEqual(['a', 'd', 'b', 'c']);
    expect(ids(moveStepTo(steps, 1, 1))).toEqual(['a', 'b', 'c', 'd']);
    expect(ids(moveStepTo(steps, 1, 9))).toEqual(['a', 'b', 'c', 'd']);
  });

  it('puts a hand-written locator first and keeps the others as backups', () => {
    const locator: Locator = {
      strategy: 'label',
      value: 'Email',
      fallbacks: [{ strategy: 'css', value: '#email' }],
    };
    const next = withCustomLocator(locator, { strategy: 'testId', value: 'email-input' });
    expect(next).toMatchObject({ strategy: 'testId', value: 'email-input' });
    expect(next.fallbacks.map(({ strategy }) => strategy)).toEqual(['label', 'css']);
    // Writing a locator it already has does not duplicate it.
    const same = withCustomLocator(next, { strategy: 'css', value: '#email' });
    expect(same.fallbacks.filter(({ value }) => value === '#email')).toHaveLength(0);
    expect(same.value).toBe('#email');
  });

  it('keeps at most five backups', () => {
    const many: Locator = {
      strategy: 'css',
      value: '.a',
      fallbacks: ['.b', '.c', '.d', '.e', '.f'].map((value) => ({ strategy: 'css', value })),
    };
    expect(withCustomLocator(many, { strategy: 'css', value: '.new' }).fallbacks).toHaveLength(5);
  });

  it('rejects an empty value and a name on a non-role locator', () => {
    expect(customLocatorProblem({ strategy: 'css', value: '' })).toBe('value');
    expect(customLocatorProblem({ strategy: 'css', value: '.x', name: 'oops' })).toBe('value');
    expect(customLocatorProblem({ strategy: 'role', value: 'button', name: 'OK' })).toBeUndefined();
  });
});

describe('step list editing', () => {
  const steps = [click('a'), click('b'), click('c')];

  it('moves a step without mutating the original and stays inside the list', () => {
    expect(ids(moveStep(steps, 1, -1))).toEqual(['b', 'a', 'c']);
    expect(ids(moveStep(steps, 1, 1))).toEqual(['a', 'c', 'b']);
    expect(ids(moveStep(steps, 0, -1))).toEqual(['a', 'b', 'c']);
    expect(ids(moveStep(steps, 2, 1))).toEqual(['a', 'b', 'c']);
    expect(ids(steps)).toEqual(['a', 'b', 'c']);
  });

  it('removes and inserts', () => {
    expect(ids(removeStep(steps, 'b'))).toEqual(['a', 'c']);
    expect(ids(insertStepAfter(steps, 0, click('x')))).toEqual(['a', 'x', 'b', 'c']);
    expect(ids(insertStepAfter(steps, -1, click('x')))).toEqual(['x', 'a', 'b', 'c']);
  });
});

describe('locator choice', () => {
  it('lists the preferred locator first, then the backups', () => {
    expect(candidatesOf(locator).map(({ strategy }) => strategy)).toEqual(['role', 'text', 'css']);
  });

  it('promotes a backup and keeps the old preferred one as a backup', () => {
    const next = preferCandidate(locator, 2);
    expect(next).toMatchObject({ strategy: 'css', value: '#save' });
    expect(next.fallbacks.map(({ strategy }) => strategy)).toEqual(['role', 'text']);
    expect(next.fallbacks[0]).toMatchObject({ name: 'Save' });
    expect(preferCandidate(locator, 0)).toBe(locator);
  });

  it('replaces the locator inside a step', () => {
    const next = withLocator(click('a'), 'target', preferCandidate(locator, 1));
    expect(next.type === StepType.Click && next.target.strategy).toBe('text');
  });
});

describe('inserted waits', () => {
  it('builds delay and url waits, and a visible wait from the previous step', () => {
    expect(newWaitStep('delay', undefined, 'w')).toMatchObject({
      condition: { kind: 'delay', ms: 1000 },
    });
    expect(newWaitStep('url', undefined, 'w')).toMatchObject({ condition: { kind: 'url' } });
    expect(newWaitStep('visible', click('a'), 'w')).toMatchObject({
      condition: { kind: 'visible', target: { strategy: 'role' } },
    });
    expect(newWaitStep('visible', undefined, 'w')).toBeUndefined();
  });
});

describe('variable suggestions', () => {
  const fill = (id: string, text: string): Step => ({
    id,
    type: StepType.Fill,
    enabled: true,
    target: locator,
    value: { kind: 'text', text },
  });
  const variables = [
    { name: 'EMAIL', isSecret: false, value: 'ana@example.com' },
    { name: 'PASSWORD', isSecret: true, value: null },
    { name: 'EMPTY', isSecret: false, value: '' },
  ];

  it('suggests the variable whose value was typed', () => {
    expect(suggestVariables([fill('a', 'ana@example.com'), fill('b', 'other')], variables)).toEqual(
      [{ stepId: 'a', name: 'EMAIL', text: 'ana@example.com' }],
    );
  });

  it('ignores empty text, secrets, and steps that already use a variable', () => {
    const already: Step = { ...fill('c', ''), value: { kind: 'variable', name: 'EMAIL' } } as Step;
    expect(suggestVariables([fill('a', ''), already, click('d')], variables)).toEqual([]);
  });

  it('turns a fill step into a variable reference', () => {
    const next = applyVariable(fill('a', 'ana@example.com'), 'EMAIL');
    expect(next).toMatchObject({ value: { kind: 'variable', name: 'EMAIL' } });
    expect(applyVariable(click('x'), 'EMAIL')).toEqual(click('x'));
  });
});
