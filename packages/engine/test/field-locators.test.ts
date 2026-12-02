import { describe, expect, it } from 'vitest';
import { PageFieldKind } from '@vibetesting/contracts';
import {
  kindOf,
  locatorCandidates,
  makeUnique,
  suggestVariableName,
  toVariableName,
  type RawField,
} from '../src/inspector/field-locators.ts';

const field = (overrides: Partial<RawField>): RawField => ({
  formIndex: 0,
  tag: 'input',
  type: 'text',
  id: '',
  name: '',
  label: '',
  ariaLabel: '',
  placeholder: '',
  title: '',
  testId: '',
  required: false,
  options: [],
  ...overrides,
});

describe('variable names', () => {
  it('turns attribute text into upper snake case', () => {
    expect(toVariableName('userName')).toBe('USER_NAME');
    expect(toVariableName('user-name')).toBe('USER_NAME');
    expect(toVariableName('Seu e-mail')).toBe('SEU_E_MAIL');
    expect(toVariableName('Endereço')).toBe('ENDERECO');
    expect(toVariableName('123abc')).toBe('FIELD_123ABC');
    expect(toVariableName('***')).toBe('');
  });

  it('proposes PASSWORD for password inputs and falls back by kind', () => {
    expect(suggestVariableName(field({ type: 'password', name: 'pw' }))).toBe('PASSWORD');
    expect(suggestVariableName(field({ name: 'email' }))).toBe('EMAIL');
    expect(suggestVariableName(field({ label: 'Company name' }))).toBe('COMPANY_NAME');
    expect(suggestVariableName(field({ type: 'email' }))).toBe('EMAIL');
    expect(suggestVariableName(field({}))).toBe('FIELD');
  });

  it('makes names unique within a page', () => {
    expect(makeUnique(['EMAIL', 'EMAIL', 'NAME', 'EMAIL'])).toEqual([
      'EMAIL',
      'EMAIL_2',
      'NAME',
      'EMAIL_3',
    ]);
  });
});

describe('field kinds and locator candidates', () => {
  it('maps tags and types to kinds', () => {
    expect(kindOf(field({ tag: 'select', type: '' }))).toBe(PageFieldKind.Select);
    expect(kindOf(field({ tag: 'textarea', type: '' }))).toBe(PageFieldKind.Textarea);
    expect(kindOf(field({ type: 'checkbox' }))).toBe(PageFieldKind.Checkbox);
    expect(kindOf(field({ type: 'something-new' }))).toBe(PageFieldKind.Text);
  });

  it('proposes semantic candidates before CSS', () => {
    const candidates = locatorCandidates(
      field({ id: 'email', name: 'email', label: 'Email', testId: 'email-input' }),
    );
    expect(candidates.map(({ strategy }) => strategy)).toEqual(['role', 'label', 'testId', 'css']);
    expect(candidates[0]).toEqual({ strategy: 'role', value: 'textbox', name: 'Email' });
    expect(candidates.at(-1)).toEqual({ strategy: 'css', value: '#email' });
  });

  it('has no role candidate for password inputs and escapes attribute values', () => {
    const candidates = locatorCandidates(
      field({ type: 'password', name: 'pa"ss', label: 'Password' }),
    );
    expect(candidates.map(({ strategy }) => strategy)).toEqual(['label', 'css']);
    expect(candidates[1]).toEqual({ strategy: 'css', value: 'input[name="pa\\"ss"]' });
  });
});
