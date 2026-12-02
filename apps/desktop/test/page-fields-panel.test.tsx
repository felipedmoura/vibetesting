import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PageFieldKind,
  RpcMethod,
  type EnvironmentResource,
  type PageInspectionResource,
} from '@vibetesting/contracts';
import type { Step } from '@vibetesting/workflow-schema';
import i18n from '../src/i18n/index.ts';

const requests: { method: string; params: Record<string, unknown> }[] = [];
const secrets: { secretRef: string; value: string }[] = [];

const inspection: PageInspectionResource = {
  url: 'http://demo.example.com/login',
  title: 'Sign in',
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
        },
      ],
    },
  ],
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

const environment = { id: 'env-1', variables: [] } as unknown as EnvironmentResource;

beforeEach(async () => {
  Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
  await i18n.changeLanguage('en');
});

afterEach(() => {
  cleanup();
  requests.length = 0;
  secrets.length = 0;
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

describe('page fields panel', () => {
  it('reads the page, saves the variables and offers the matching steps', async () => {
    const added: Step[][] = [];
    const changed = vi.fn();
    render(
      <PageFieldsPanel
        environment={environment}
        url="/login"
        onAdd={(steps) => added.push(steps)}
        onEnvironmentChanged={changed}
      />,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Read the page' }));
    });
    expect(requests[0]).toEqual({
      method: RpcMethod.PagesInspect,
      params: { environmentId: 'env-1', url: '/login' },
    });

    // Variables without a value cannot be applied yet.
    const add = screen.getByRole('button', { name: 'Add 2 steps' });
    expect(add).toHaveProperty('disabled', true);

    const values = screen.getAllByLabelText('Value');
    fireEvent.change(values[0]!, { target: { value: 'ana@example.com' } });
    fireEvent.change(values[1]!, { target: { value: 's3cret' } });
    expect(add).toHaveProperty('disabled', false);

    await act(async () => {
      fireEvent.click(add);
    });

    const saved = requests.filter(({ method }) => method === RpcMethod.EnvironmentVariablesSet);
    expect(saved.map(({ params }) => params)).toEqual([
      { environmentId: 'env-1', name: 'EMAIL', isSecret: false, value: 'ana@example.com' },
      // A secret never reaches the engine: only its name does.
      { environmentId: 'env-1', name: 'PASSWORD', isSecret: true, value: null },
    ]);
    expect(secrets).toEqual([{ secretRef: 'vt-secret-1', value: 's3cret' }]);
    expect(changed).toHaveBeenCalled();
    expect(added[0]?.map((step) => step.type)).toEqual(['fill', 'fill']);
    expect(added[0]?.[1]).toMatchObject({ value: { kind: 'variable', name: 'PASSWORD' } });
  });

  it('leaves a field out when it is unchecked', async () => {
    const added: Step[][] = [];
    render(
      <PageFieldsPanel
        environment={environment}
        url="/login"
        onAdd={(steps) => added.push(steps)}
        onEnvironmentChanged={() => undefined}
      />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Read the page' }));
    });

    fireEvent.click(screen.getByRole('checkbox', { name: /Password/ }));
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: 'ana@example.com' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add 1 step' }));
    });

    expect(added[0]).toHaveLength(1);
    expect(added[0]?.[0]).toMatchObject({ value: { kind: 'variable', name: 'EMAIL' } });
  });
});
