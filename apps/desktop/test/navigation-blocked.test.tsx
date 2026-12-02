import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserStatus, RpcMethod, RpcNotification } from '@vibetesting/contracts';
import i18n from '../src/i18n/index.ts';

type Listener = (event: { payload: unknown }) => void;
const listeners = new Map<string, Listener[]>();
const requests: { method: string; params: Record<string, unknown> }[] = [];

vi.mock('@tauri-apps/api/event', () => ({
  listen: (name: string, handler: Listener) => {
    listeners.set(name, [...(listeners.get(name) ?? []), handler]);
    return Promise.resolve(() => undefined);
  },
}));

const environment = {
  id: 'env-1',
  projectId: 'project-1',
  allowedDomains: ['auth.example.com'],
};

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (command: string, args: { method: string; params: Record<string, unknown> }) => {
    if (command === 'engine_status') return Promise.resolve({ running: true });
    requests.push({ method: args.method, params: args.params });
    if (args.method === RpcMethod.BrowserStatus) {
      return Promise.resolve({ status: 'idle', browserVersion: '1', session: null });
    }
    if (args.method === RpcMethod.EnvironmentsList) return Promise.resolve([environment]);
    return Promise.resolve({});
  },
}));

const { RuntimeProvider, useRuntime } = await import('../src/features/browser/BrowserContext.tsx');
const { NavigationBlockedBanner } =
  await import('../src/features/browser/NavigationBlockedBanner.tsx');

/** Delivers an engine notification the way the Rust shell does. */
const emit = (method: string, params: unknown) =>
  act(async () => {
    for (const handler of listeners.get('engine://notification') ?? []) {
      handler({ payload: { method, params } });
    }
  });

/** Shows what the app would open for editing. */
function EditProbe() {
  const { editRequest } = useRuntime();
  return <output aria-label="edit request">{editRequest?.environmentId ?? 'none'}</output>;
}

const blocked = {
  projectId: 'project-1',
  environmentId: 'env-1',
  environmentName: 'QA',
  host: 'demo-qa.example.com',
};

beforeEach(async () => {
  Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
  await i18n.changeLanguage('en');
  await act(async () => {
    render(
      <RuntimeProvider>
        <NavigationBlockedBanner />
        <EditProbe />
      </RuntimeProvider>,
    );
  });
});

afterEach(() => {
  cleanup();
  listeners.clear();
  requests.length = 0;
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

describe('navigation blocked banner', () => {
  it('names the blocked host and the environment', async () => {
    expect(screen.queryByRole('alert')).toBeNull();

    await emit(RpcNotification.BrowserNavigationBlocked, blocked);

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('demo-qa.example.com');
    expect(alert.textContent).toContain('“QA”');
  });

  it('survives the session ending and goes away when a new one starts', async () => {
    await emit(RpcNotification.BrowserNavigationBlocked, blocked);
    await emit(RpcNotification.BrowserStateChanged, {
      status: BrowserStatus.Running,
      browserVersion: '1',
      session: null,
    });
    expect(screen.queryByRole('alert')).not.toBeNull();

    await emit(RpcNotification.BrowserStateChanged, {
      status: BrowserStatus.Idle,
      browserVersion: '1',
      session: null,
    });
    expect(screen.queryByRole('alert')).not.toBeNull();

    await emit(RpcNotification.BrowserStateChanged, {
      status: BrowserStatus.Launching,
      browserVersion: '1',
      session: null,
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('allows the host in the environment with one click', async () => {
    await emit(RpcNotification.BrowserNavigationBlocked, blocked);
    await emit(RpcNotification.BrowserStateChanged, {
      status: BrowserStatus.Running,
      browserVersion: '1',
      session: null,
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Allow demo-qa.example.com' }));
    });

    expect(requests.find(({ method }) => method === RpcMethod.EnvironmentsUpdate)?.params).toEqual({
      id: 'env-1',
      allowedDomains: ['auth.example.com', 'demo-qa.example.com'],
    });
    expect(screen.getByRole('alert').textContent).toContain('Reload the page');
  });

  it('can turn the restriction off instead', async () => {
    await emit(RpcNotification.BrowserNavigationBlocked, blocked);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Turn off the restriction' }));
    });

    expect(requests.find(({ method }) => method === RpcMethod.EnvironmentsUpdate)?.params).toEqual({
      id: 'env-1',
      restrictNavigation: false,
    });
  });

  it('offers to edit the environment instead', async () => {
    await emit(RpcNotification.BrowserNavigationBlocked, blocked);
    expect(screen.getByLabelText('edit request').textContent).toBe('none');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Edit environment' }));
    });

    expect(screen.getByLabelText('edit request').textContent).toBe('env-1');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
