import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RpcMethod } from '@vibetesting/contracts';
import i18n from '../src/i18n/index.ts';

const requests: { method: string; params: Record<string, unknown> }[] = [];

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (_command: string, args: { method: string; params: Record<string, unknown> }) => {
    requests.push({ method: args.method, params: args.params });
    return Promise.resolve({ id: 'project-1' });
  },
}));

const { ProjectForm } = await import('../src/features/projects/ProjectForm.tsx');

beforeEach(async () => {
  Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
  await i18n.changeLanguage('en');
});

afterEach(() => {
  cleanup();
  requests.length = 0;
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

async function submitWith(restricted: boolean) {
  render(<ProjectForm onSaved={() => undefined} onCancel={() => undefined} />);
  fireEvent.change(screen.getByLabelText('Name', { selector: '#' + nameFieldId() }), {
    target: { value: 'App' },
  });
  fireEvent.change(screen.getByPlaceholderText('https://staging.example.com'), {
    target: { value: 'https://demo-qa.example.com' },
  });
  const checkbox = screen.getByRole('checkbox', { name: /Only allow the addresses below/ });
  if ((checkbox as HTMLInputElement).checked !== restricted) fireEvent.click(checkbox);
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
  });
  return requests.find(({ method }) => method === RpcMethod.ProjectsCreate)?.params;
}

/** The first text input is the project name (the label wraps the control). */
function nameFieldId(): string {
  return document.querySelector('input.input')!.id;
}

describe('project form', () => {
  it('restricts navigation of the first environment by default', async () => {
    expect(await submitWith(true)).toMatchObject({
      initialEnvironment: { baseUrl: 'https://demo-qa.example.com', restrictNavigation: true },
    });
  });

  it('lets the user turn the restriction off right when creating the project', async () => {
    expect(await submitWith(false)).toMatchObject({
      initialEnvironment: { restrictNavigation: false },
    });
  });
});
