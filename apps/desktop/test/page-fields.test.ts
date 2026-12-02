import { describe, expect, it } from 'vitest';
import { PageFieldKind, type PageFieldResource } from '@vibetesting/contracts';
import type { Locator, Step } from '@vibetesting/workflow-schema';
import {
  applyChoices,
  coveringStep,
  initialChoice,
  pageSection,
  problemWith,
  stepForChoice,
  type FieldChoice,
} from '../src/lib/page-fields.ts';

const locator: Locator = { strategy: 'label', value: 'Email', fallbacks: [] };

const field = (overrides: Partial<PageFieldResource>): PageFieldResource => ({
  kind: PageFieldKind.Email,
  label: 'Email',
  name: 'email',
  placeholder: null,
  required: true,
  options: [],
  locator,
  suggestedName: 'EMAIL',
  box: null,
  ...overrides,
});

const choice = (overrides: Partial<PageFieldResource> = {}, rest: Partial<FieldChoice> = {}) => ({
  ...initialChoice(field(overrides), true, () => undefined),
  ...rest,
});

describe('initial choices', () => {
  it('suggests the proposed name, treats passwords as secrets and skips unfindable fields', () => {
    expect(choice()).toMatchObject({ include: true, variableName: 'EMAIL', secret: false });
    expect(choice({ kind: PageFieldKind.Password }).secret).toBe(true);
    expect(choice({ locator: null }).include).toBe(false);
  });

  it('prefills the value of an existing plain variable', () => {
    const prefilled = initialChoice(field({}), true, (name) =>
      name === 'EMAIL' ? 'ana@example.com' : undefined,
    );
    expect(prefilled.value).toBe('ana@example.com');
  });
});

describe('steps for choices', () => {
  it('types text fields through a variable', () => {
    expect(stepForChoice(choice(), 'id-1')).toEqual({
      id: 'id-1',
      enabled: true,
      type: 'fill',
      target: locator,
      value: { kind: 'variable', name: 'EMAIL' },
    });
  });

  it('chooses a list option by its visible text and sets checkboxes', () => {
    const list = choice({ kind: PageFieldKind.Select, options: ['Pro plan', 'Free'] });
    expect(stepForChoice(list, 'a')).toMatchObject({
      type: 'select',
      option: { by: 'label', value: 'Pro plan' },
    });
    const box = choice({ kind: PageFieldKind.Checkbox }, { checked: false });
    expect(stepForChoice(box, 'b')).toMatchObject({ type: 'check', checked: false });
  });

  it('makes no step for excluded or unfindable fields', () => {
    expect(stepForChoice(choice({}, { include: false }), 'a')).toBeUndefined();
    expect(stepForChoice(choice({ locator: null }, { include: true }), 'a')).toBeUndefined();
  });
});

describe('problems', () => {
  const exists = (name: string) => name === 'PASSWORD';

  it('needs a valid variable name and a value for a new variable', () => {
    expect(problemWith(choice({}, { variableName: '1bad' }), exists)).toBe('invalid_name');
    expect(problemWith(choice(), exists)).toBe('missing_value');
    expect(problemWith(choice({}, { value: 'ana@example.com' }), exists)).toBeUndefined();
  });

  it('lets an existing variable keep its value when none is typed', () => {
    expect(problemWith(choice({}, { variableName: 'PASSWORD' }), exists)).toBeUndefined();
  });

  it('ignores excluded fields and asks for a list option', () => {
    expect(problemWith(choice({}, { include: false }), exists)).toBeUndefined();
    const list = choice({ kind: PageFieldKind.Select }, { option: '' });
    expect(problemWith(list, exists)).toBe('missing_option');
  });
});

const navigate: Step = { id: 'n1', enabled: true, type: 'navigate', url: '/login' };
const typed: Step = {
  id: 'f1',
  enabled: true,
  type: 'fill',
  target: { strategy: 'label', value: 'Email', fallbacks: [] },
  value: { kind: 'text', text: 'ana@example.com' },
};
const next: Step = { id: 'n2', enabled: true, type: 'navigate', url: '/home' };

describe('recorded steps', () => {
  it('limits a page to the steps before the next navigation', () => {
    const section = pageSection([navigate, typed, next, typed], 0);
    expect(section).toEqual([{ step: typed, position: 2 }]);
  });

  it('finds the step that already fills a control and keeps its text', () => {
    const section = pageSection([navigate, typed], 0);
    expect(coveringStep(field({}), section)).toEqual({
      id: 'f1',
      position: 2,
      kind: 'text',
      text: 'ana@example.com',
    });
    expect(coveringStep(field({ locator: null }), section)).toBeUndefined();
  });

  it('turns a covered step into a variable without adding a duplicate', () => {
    const covered = coveringStep(field({}), pageSection([navigate, typed], 0));
    const chosen = initialChoice(field({}), true, () => undefined, covered);
    expect(chosen.value).toBe('ana@example.com');
    const result = applyChoices([navigate, typed], 0, [chosen], () => 'new');
    expect(result).toHaveLength(2);
    expect(result[1]).toMatchObject({ id: 'f1', value: { kind: 'variable', name: 'EMAIL' } });
  });

  it('adds new steps right after the navigate step', () => {
    const chosen = initialChoice(field({}), true, () => undefined);
    const result = applyChoices([navigate, next], 0, [{ ...chosen, value: 'x' }], () => 'new');
    expect(result.map(({ id }) => id)).toEqual(['n1', 'new', 'n2']);
  });
});
