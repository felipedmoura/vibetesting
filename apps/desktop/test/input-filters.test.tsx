import '../src/i18n/index.ts';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Field } from '../src/components/Field.tsx';
import {
  Limits,
  cleanLine,
  cleanSecret,
  cleanText,
  cleanVariableName,
  normalizeDomains,
  normalizeUrl,
} from '../src/lib/input-filters.ts';

afterEach(cleanup);

describe('input filters', () => {
  it('keeps names on one line, trimmed at the start and within the limit', () => {
    expect(cleanLine('   Checkout\tflow\n  v2')).toBe('Checkout flow v2');
    expect(cleanLine('a'.repeat(500))).toHaveLength(Limits.name);
    expect(cleanLine('ab', 1)).toBe('a');
  });

  it('removes control characters from free text but keeps line breaks', () => {
    expect(cleanText('one\ntwo\u0000\u0007\tthree')).toBe('one\ntwo\tthree');
    expect(cleanText('x'.repeat(10), 4)).toBe('xxxx');
  });

  it('turns anything typed into a valid variable name', () => {
    expect(cleanVariableName('user email')).toBe('USER_EMAIL');
    expect(cleanVariableName('api-key.v2')).toBe('API_KEY_V2');
    expect(cleanVariableName('9lives!')).toBe('LIVES');
    expect(cleanVariableName('ação_é')).toBe('AO_');
    expect(cleanVariableName('a'.repeat(100))).toHaveLength(Limits.variableName);
  });

  it('adds the scheme that was left out of an address', () => {
    expect(normalizeUrl('  staging.example.com/app ')).toBe('https://staging.example.com/app');
    expect(normalizeUrl('localhost:3000')).toBe('http://localhost:3000');
    expect(normalizeUrl('127.0.0.1:8080/x')).toBe('http://127.0.0.1:8080/x');
    expect(normalizeUrl('HTTPS://Example.com')).toBe('https://Example.com');
    expect(normalizeUrl('//cdn.example.com')).toBe('https://cdn.example.com');
    expect(normalizeUrl('')).toBe('');
  });

  it('leaves what it cannot understand for the engine to reject', () => {
    expect(normalizeUrl('not an address')).toBe('not an address');
    expect(normalizeUrl('ftp://files.example.com')).toBe('ftp://files.example.com');
    expect(normalizeUrl('hello')).toBe('hello');
  });

  it('cleans a list of hosts into one lower-case host per line', () => {
    expect(
      normalizeDomains(
        'Auth.Example.com, https://cdn.example.com/path ; *.EXAMPLE.org:8443\nauth.example.com',
      ),
    ).toBe('auth.example.com\ncdn.example.com\n*.example.org');
    expect(normalizeDomains('  ')).toBe('');
  });

  it('drops blanks pasted into a key', () => {
    expect(cleanSecret(' sk-abc \n def')).toBe('sk-abcdef');
    expect(cleanSecret('k'.repeat(900))).toHaveLength(Limits.apiKey);
  });
});

describe('Field counter', () => {
  const field = (length: number) => (
    <Field label="Name" counter={{ value: length, max: 100 }}>
      {({ id }) => <input id={id} />}
    </Field>
  );

  it('only appears close to the limit and flags a full field', () => {
    const { rerender } = render(field(10));
    expect(screen.queryByText(/\/100/)).toBeNull();
    rerender(field(85));
    expect(screen.getByText('85/100').getAttribute('data-full')).toBeNull();
    rerender(field(100));
    expect(screen.getByText('100/100').getAttribute('data-full')).toBe('true');
  });
});

describe('forms apply the filters', () => {
  it('cleans a variable name and an address as the user types and leaves', async () => {
    vi.resetModules();
    vi.doMock('@tauri-apps/api/core', () => ({ invoke: () => Promise.resolve({}) }));
    Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
    const { ProjectForm } = await import('../src/features/projects/ProjectForm.tsx');
    render(<ProjectForm onSaved={() => undefined} onCancel={() => undefined} />);

    const name = screen.getByPlaceholderText('My application') as HTMLInputElement;
    fireEvent.change(name, { target: { value: '   Shop\n  front' } });
    expect(name.value).toBe('Shop front');
    expect(name.maxLength).toBe(Limits.name);

    const url = screen.getByPlaceholderText('https://staging.example.com') as HTMLInputElement;
    fireEvent.change(url, { target: { value: ' localhost:3000 ' } });
    expect(url.value).toBe('localhost:3000');
    fireEvent.blur(url);
    expect(url.value).toBe('http://localhost:3000');
    expect(url.maxLength).toBe(Limits.url);

    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  });
});
