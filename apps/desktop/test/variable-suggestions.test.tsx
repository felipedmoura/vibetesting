import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RpcMethod,
  type EnvironmentResource,
  type EnvironmentVariableResource,
} from '@vibetesting/contracts';
import { StepType, type Locator, type Step } from '@vibetesting/workflow-schema';
import i18n from '../src/i18n/index.ts';

const requests: { method: string; params: Record<string, unknown> }[] = [];

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (_command: string, args: { method: string; params: Record<string, unknown> }) => {
    requests.push({ method: args.method, params: args.params });
    return Promise.resolve({ id: 'workflow-1', variables: [] });
  },
}));

const { SaveRecordingForm } = await import('../src/features/workflows/SaveRecordingForm.tsx');

const emailField: Locator = { strategy: 'label', value: 'Email', fallbacks: [] };

const typed = (id: string, text: string): Step => ({
  id,
  type: StepType.Fill,
  enabled: true,
  target: emailField,
  value: { kind: 'text', text },
});

const variables: EnvironmentVariableResource[] = [
  { id: 'v1', name: 'EMAIL', isSecret: false, value: 'ana@example.com', secretRef: null },
  { id: 'v2', name: 'PASSWORD', isSecret: true, value: null, secretRef: 'vt-secret-x' },
];

beforeEach(async () => {
  Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
  await i18n.changeLanguage('en');
});

afterEach(() => {
  cleanup();
  requests.length = 0;
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

describe('variable suggestions when reviewing a recording', () => {
  it('offers the variable whose value was typed and saves the converted step', async () => {
    render(
      <SaveRecordingForm
        draft={{
          recordingId: 'rec-1',
          stepShots: [],
          environmentId: 'env-1',
          warnings: [],
          steps: [typed('a', 'ana@example.com'), typed('b', 'something else')],
        }}
        environment={{ id: 'env-1', variables } as unknown as EnvironmentResource}
        onEnvironmentChanged={() => undefined}
        onSaved={() => undefined}
        onDiscard={() => undefined}
      />,
    );

    expect(screen.getByRole('group').textContent).toContain('Step 1 types “ana@example.com”');
    fireEvent.click(screen.getByRole('button', { name: 'Use EMAIL' }));
    expect(screen.queryByRole('group')).toBeNull();

    fireEvent.change(document.querySelector('input.input')!, { target: { value: 'Login' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save recording' }));
    });

    const saved = requests.find(({ method }) => method === RpcMethod.WorkflowsCreate)?.params;
    const steps = saved?.steps as Step[];
    expect(steps[0]).toMatchObject({ value: { kind: 'variable', name: 'EMAIL' } });
    expect(steps[1]).toMatchObject({ value: { kind: 'text', text: 'something else' } });
  });

  it('shows no suggestion when no typed value matches a plain variable', () => {
    render(
      <SaveRecordingForm
        draft={{
          recordingId: 'rec-1',
          stepShots: [],
          environmentId: 'env-1',
          warnings: [],
          steps: [typed('a', 'unrelated')],
        }}
        environment={{ id: 'env-1', variables } as unknown as EnvironmentResource}
        onEnvironmentChanged={() => undefined}
        onSaved={() => undefined}
        onDiscard={() => undefined}
      />,
    );
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('offers to create a variable that the steps use but the environment lacks', async () => {
    const onChanged = vi.fn();
    render(
      <SaveRecordingForm
        draft={{
          recordingId: 'rec-1',
          stepShots: [],
          environmentId: 'env-1',
          warnings: [],
          steps: [
            {
              id: 'p',
              type: StepType.Fill,
              enabled: true,
              target: emailField,
              value: { kind: 'variable', name: 'TOKEN' },
            },
          ],
        }}
        environment={{ id: 'env-1', variables: [] } as unknown as EnvironmentResource}
        onEnvironmentChanged={onChanged}
        onSaved={() => undefined}
        onDiscard={() => undefined}
      />,
    );

    expect(screen.getByRole('group', { name: 'Variables to create' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create variable' }));
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: 'abc' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save variable' }));
    });
    expect(
      requests.find(({ method }) => method === RpcMethod.EnvironmentVariablesSet)?.params,
    ).toMatchObject({ name: 'TOKEN' });
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('shows the picture taken after a step and saves with the recording id', async () => {
    render(
      <SaveRecordingForm
        draft={{
          recordingId: 'rec-1',
          stepShots: ['a'],
          environmentId: 'env-1',
          warnings: [],
          steps: [typed('a', 'unrelated'), typed('b', 'other')],
        }}
        environment={{ id: 'env-1', variables: [] } as unknown as EnvironmentResource}
        onEnvironmentChanged={() => undefined}
        onSaved={() => undefined}
        onDiscard={() => undefined}
      />,
    );

    // Only the step with a picture offers it.
    const show = screen.getByRole('button', { name: 'Page after this step' });
    await act(async () => {
      fireEvent.click(show);
    });
    expect(requests.find(({ method }) => method === RpcMethod.RecorderStepShot)?.params).toEqual({
      recordingId: 'rec-1',
      stepId: 'a',
    });

    fireEvent.change(document.querySelector('input.input')!, { target: { value: 'Flow' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save recording' }));
    });
    expect(
      requests.find(({ method }) => method === RpcMethod.WorkflowsCreate)?.params,
    ).toMatchObject({ recordingId: 'rec-1' });
  });
});
