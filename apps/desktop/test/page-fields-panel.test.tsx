import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PageFieldKind,
  RpcMethod,
  type EnvironmentResource,
  type PageInspectionResource,
} from '@vibetesting/contracts';
import type { Locator, Step } from '@vibetesting/workflow-schema';
import i18n from '../src/i18n/index.ts';

const requests: { method: string; params: Record<string, unknown> }[] = [];
const secrets: { secretRef: string; value: string }[] = [];
/** What `pages.snapshot` answers: null = the page was never read. */
let stored: PageInspectionResource | null = null;

const inspection: PageInspectionResource = {
  url: 'http://demo.example.com/login',
  title: 'Sign in',
  capturedAt: '2026-01-02T10:00:00.000Z',
  forms: [
    {
      inForm: true,
      fields: [
        {
          kind: PageFieldKind.Email,
          label: 'Email',
          name: 'email',
          placeholder: null,
          required: true,
          options: [],
          locator: { strategy: 'label', value: 'Email', fallbacks: [] },
          suggestedName: 'EMAIL',
          box: { x: 0.1, y: 0.1, width: 0.5, height: 0.05 },
        },
        {
          kind: PageFieldKind.Password,
          label: 'Password',
          name: 'password',
          placeholder: null,
          required: false,
          options: [],
          locator: { strategy: 'label', value: 'Password', fallbacks: [] },
          suggestedName: 'PASSWORD',
          box: { x: 0.1, y: 0.2, width: 0.5, height: 0.05 },
        },
      ],
    },
  ],
  screenshot: { data: 'AAAA', width: 1280, height: 800 },
};

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (
    command: string,
    args: { method?: string; params?: Record<string, unknown>; secretRef?: string; value?: string },
  ) => {
    if (command === 'secret_store') {
      secrets.push({ secretRef: args.secretRef ?? '', value: args.value ?? '' });
      return Promise.resolve();
    }
    requests.push({ method: args.method ?? '', params: args.params ?? {} });
    if (args.method === RpcMethod.PagesSnapshot) return Promise.resolve(stored);
    if (args.method === RpcMethod.PagesInspect) return Promise.resolve(inspection);
    if (args.method === RpcMethod.EnvironmentVariablesSet) {
      return Promise.resolve({
        variables: [
          { name: args.params?.name, isSecret: args.params?.isSecret, secretRef: 'vt-secret-1' },
        ],
      });
    }
    return Promise.resolve({});
  },
}));

const { PageFieldsPanel } = await import('../src/features/workflows/PageFieldsPanel.tsx');
const { resetPageInspections } = await import('../src/lib/page-inspections.ts');

const environment = { id: 'env-1', variables: [] } as unknown as EnvironmentResource;

beforeEach(async () => {
  Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
  await i18n.changeLanguage('en');
});

afterEach(() => {
  cleanup();
  resetPageInspections();
  stored = null;
  requests.length = 0;
  secrets.length = 0;
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

const locator = (value: string): Locator => ({ strategy: 'label', value, fallbacks: [] });
const navigate: Step = { id: 'n1', enabled: true, type: 'navigate', url: '/login' };
const typedEmail: Step = {
  id: 'f1',
  enabled: true,
  type: 'fill',
  target: locator('Email'),
  value: { kind: 'text', text: 'ana@example.com' },
};

describe('page fields panel', () => {
  it('reads the page on its own and shows each identifier', async () => {
    render(
      <PageFieldsPanel
        environment={environment}
        steps={[navigate]}
        index={0}
        onApply={() => undefined}
        onEnvironmentChanged={() => undefined}
      />,
    );
    await act(async () => undefined);
    // Nothing stored yet: the page is read once, then kept by the engine.
    expect(requests.slice(0, 2)).toEqual([
      { method: RpcMethod.PagesSnapshot, params: { environmentId: 'env-1', url: '/login' } },
      { method: RpcMethod.PagesInspect, params: { environmentId: 'env-1', url: '/login' } },
    ]);
    expect(screen.getAllByText('Identifier')).toHaveLength(2);
    // The screenshot marks each field with its number.
    expect(screen.getAllByRole('button', { name: /Field [12]:/ })).toHaveLength(2);
  });

  it('saves the variables and adds the matching steps after the page', async () => {
    const applied: Step[][] = [];
    const changed = vi.fn();
    render(
      <PageFieldsPanel
        environment={environment}
        steps={[navigate]}
        index={0}
        onApply={(steps) => applied.push(steps)}
        onEnvironmentChanged={changed}
      />,
    );
    await act(async () => undefined);

    const apply = screen.getByRole('button', { name: 'Apply 2 fields' });
    expect(apply).toHaveProperty('disabled', true);

    const values = screen.getAllByLabelText('Value');
    fireEvent.change(values[0]!, { target: { value: 'ana@example.com' } });
    fireEvent.change(values[1]!, { target: { value: 's3cret' } });
    expect(apply).toHaveProperty('disabled', false);

    await act(async () => {
      fireEvent.click(apply);
    });

    const saved = requests.filter(({ method }) => method === RpcMethod.EnvironmentVariablesSet);
    expect(saved.map(({ params }) => params)).toEqual([
      { environmentId: 'env-1', name: 'EMAIL', isSecret: false, value: 'ana@example.com' },
      // A secret never reaches the engine: only its name does.
      { environmentId: 'env-1', name: 'PASSWORD', isSecret: true, value: null },
    ]);
    expect(secrets).toEqual([{ secretRef: 'vt-secret-1', value: 's3cret' }]);
    expect(changed).toHaveBeenCalled();
    expect(applied[0]?.map((step) => step.type)).toEqual(['navigate', 'fill', 'fill']);
    expect(applied[0]?.[2]).toMatchObject({ value: { kind: 'variable', name: 'PASSWORD' } });
  });

  it('points an already recorded step at the variable instead of duplicating it', async () => {
    const applied: Step[][] = [];
    render(
      <PageFieldsPanel
        environment={environment}
        steps={[navigate, typedEmail]}
        index={0}
        onApply={(steps) => applied.push(steps)}
        onEnvironmentChanged={() => undefined}
      />,
    );
    await act(async () => undefined);

    expect(screen.getByText('Already in step 2')).toBeTruthy();
    // The typed text becomes the variable's value.
    expect(screen.getAllByLabelText('Value')[0]).toHaveProperty('value', 'ana@example.com');

    fireEvent.click(screen.getByRole('checkbox', { name: /Password/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Apply 1 field' }));
    });

    expect(applied[0]).toHaveLength(2);
    expect(applied[0]?.[1]).toMatchObject({
      id: 'f1',
      value: { kind: 'variable', name: 'EMAIL' },
    });
  });

  it('shows the stored reading without opening a browser, and reads again on request', async () => {
    stored = inspection;
    const props = {
      environment,
      steps: [navigate],
      index: 0,
      onApply: () => undefined,
      onEnvironmentChanged: () => undefined,
    };
    const methods = () => requests.map(({ method }) => method);

    const first = render(<PageFieldsPanel {...props} />);
    await act(async () => undefined);
    expect(screen.getAllByText('Identifier')).toHaveLength(2);
    expect(screen.getByText(/read /)).toBeTruthy();
    expect(methods()).toEqual([RpcMethod.PagesSnapshot]);
    first.unmount();

    // Reopened in the same session: from memory, not even a lookup.
    render(<PageFieldsPanel {...props} />);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getAllByText('Identifier')).toHaveLength(2);
    expect(methods()).toEqual([RpcMethod.PagesSnapshot]);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Read again' }));
    });
    await act(async () => undefined);
    expect(methods()).toEqual([RpcMethod.PagesSnapshot, RpcMethod.PagesInspect]);
  });
});
