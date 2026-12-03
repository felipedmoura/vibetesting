import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorCode, RpcMethod, type EnvironmentResource } from '@vibetesting/contracts';
import type { Step } from '@vibetesting/workflow-schema';
import i18n from '../src/i18n/index.ts';

type Responder = (params: Record<string, unknown>) => unknown;

const requests: { method: string; params: Record<string, unknown> }[] = [];
const responders = new Map<string, Responder>();

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (_command: string, args: { method: string; params: Record<string, unknown> }) => {
    requests.push({ method: args.method, params: args.params });
    const respond = responders.get(args.method);
    if (!respond) return Promise.resolve({});
    try {
      return Promise.resolve(respond(args.params));
    } catch (error) {
      return Promise.reject(error);
    }
  },
}));
vi.mock('@tauri-apps/api/event', () => ({ listen: () => Promise.resolve(() => undefined) }));

const { AiBuilderPanel } = await import('../src/features/workflows/AiBuilderPanel.tsx');

const environment = {
  id: 'env-1',
  name: 'Staging',
  variables: [],
} as unknown as EnvironmentResource;

const navigate = (id: string, url: string): Step =>
  ({ id, type: 'navigate', url, enabled: true }) as Step;

const usage = { inputTokens: 10, outputTokens: 5 };

const draftOf = (steps: Step[], extra: Record<string, unknown> = {}) => ({
  conversationId: 'conv-1',
  name: 'Login',
  steps,
  notes: ['Assumed the login page is /login'],
  needsInput: [],
  warnings: [],
  sharedPageUrls: [],
  usage,
  ...extra,
});

const settings = (activeProvider: string | null) => ({
  activeProvider,
  sharing: 'ask',
  providers: [
    {
      kind: 'anthropic',
      model: 'm',
      baseUrl: '',
      defaultBaseUrl: 'https://api.anthropic.com',
      apiKeyRef: 'vt-secret-x',
      needsApiKey: true,
      isLocal: false,
    },
  ],
});

function renderPanel(onSaved = vi.fn()) {
  render(
    <AiBuilderPanel
      environment={environment}
      onEnvironmentChanged={() => undefined}
      onSaved={onSaved}
    />,
  );
  return onSaved;
}

const callsOf = (method: string) => requests.filter((request) => request.method === method);

beforeEach(async () => {
  Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
  await i18n.changeLanguage('en');
  responders.set(RpcMethod.AiSettingsGet, () => settings('anthropic'));
  responders.set(RpcMethod.PagesList, () => [
    { url: 'https://staging.example.com/login', title: 'Login', capturedAt: '2026-01-01' },
  ]);
});

afterEach(() => {
  cleanup();
  requests.length = 0;
  responders.clear();
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

async function writeRequest(text: string) {
  const box = await screen.findByLabelText('What should the test do?');
  fireEvent.change(box, { target: { value: text } });
}

describe('AI builder panel', () => {
  it('points to Settings when no provider is chosen', async () => {
    responders.set(RpcMethod.AiSettingsGet, () => settings(null));
    renderPanel();
    expect(await screen.findByText(/builder is off/)).toBeTruthy();
  });

  it('asks before sending page readings, then shows the draft and saves it', async () => {
    let asked = 0;
    responders.set(RpcMethod.AiDraft, (params) => {
      asked += 1;
      if (!params['shareConfirmed']) {
        throw { message: 'consent', data: { key: ErrorCode.AiConsentRequired } };
      }
      return draftOf([navigate('s1', '/login')], {
        warnings: [{ stepId: 's1', key: 'ai.warning.locator_unverified' }],
        needsInput: ['Which user should log in?'],
      });
    });
    responders.set(RpcMethod.WorkflowsCreate, () => ({ id: 'wf-1', projectId: 'p-1' }));
    const onSaved = renderPanel();

    await writeRequest('log in');
    fireEvent.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(await screen.findByText('Send page readings?')).toBeTruthy();
    expect(callsOf(RpcMethod.AiDraft)[0]?.params['pageUrls']).toEqual([
      'https://staging.example.com/login',
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Send and create draft' }));
    expect(await screen.findByText('Draft from the AI')).toBeTruthy();
    expect(asked).toBe(2);
    expect(screen.getByText('Assumed the login page is /login')).toBeTruthy();
    expect(screen.getByText('Which user should log in?')).toBeTruthy();
    expect(screen.getByText(/Step 1: This field was not found/)).toBeTruthy();
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Login');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save recording' }));
    });
    const created = callsOf(RpcMethod.WorkflowsCreate)[0]?.params;
    expect(created).toMatchObject({ environmentId: 'env-1', name: 'Login' });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('refines the draft with the current steps, summarizes the change and can undo it', async () => {
    responders.set(RpcMethod.AiDraft, (params) =>
      params['steps']
        ? draftOf([navigate('s1', '/login'), navigate('s2', '/home')])
        : draftOf([navigate('s1', '/login')]),
    );
    renderPanel();
    await writeRequest('log in');
    fireEvent.change(await screen.findByLabelText('What should the test do?'), {
      target: { value: 'log in' },
    });
    // Page readings are optional: untick the page so no consent is needed.
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Create draft' }));
    await screen.findByText('Draft from the AI');

    fireEvent.change(screen.getByLabelText('Ask for a change'), {
      target: { value: 'then open home' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Change draft' }));
    });
    expect(await screen.findByText('Added 1, changed 0, removed 0.')).toBeTruthy();
    const refine = callsOf(RpcMethod.AiDraft)[1]?.params;
    expect(refine).toMatchObject({ conversationId: 'conv-1', instruction: 'then open home' });
    expect((refine?.['steps'] as Step[]).map(({ id }) => id)).toEqual(['s1']);
    expect(document.querySelectorAll('.step-list > li')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Undo last change' }));
    expect(document.querySelectorAll('.step-list > li')).toHaveLength(1);
  });

  it('shows translated errors from the provider', async () => {
    responders.set(RpcMethod.AiDraft, () => {
      throw { message: 'x', data: { key: ErrorCode.AiUnauthorized } };
    });
    renderPanel();
    await writeRequest('log in');
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(await screen.findByText(/provider rejected the key/)).toBeTruthy();
  });
});
