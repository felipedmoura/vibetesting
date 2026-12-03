import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { RunStepStatus, type RunStepResource } from '@vibetesting/contracts';
import { StepType, type Step } from '@vibetesting/workflow-schema';
import { StepList } from '../src/components/StepList.tsx';
import i18n from '../src/i18n/index.ts';
import { describeStep, hasFragileLocator } from '../src/lib/step-summary.ts';

afterEach(cleanup);
beforeAll(() => i18n.changeLanguage('en'));

const button = { strategy: 'role', value: 'button', name: 'Sign in' } as const;

const click: Step = {
  id: 'step-1',
  type: StepType.Click,
  enabled: true,
  button: 'left',
  doubleClick: false,
  target: { ...button, fallbacks: [{ strategy: 'text', value: 'Sign in' }] },
} as Step;

const cssClick: Step = {
  ...click,
  id: 'step-2',
  target: { strategy: 'css', value: '#go', fallbacks: [] },
} as Step;

describe('describeStep', () => {
  const t = (key: string, options?: Record<string, unknown>) => String(i18n.t(key, { ...options }));

  it('describes the action and the element in plain language', () => {
    expect(describeStep(t, click)).toBe('Click button “Sign in”');
  });

  it('uses the plural form for uploads', () => {
    const upload = {
      id: 'u',
      type: StepType.Upload,
      enabled: true,
      files: ['a.txt', 'b.txt'],
      target: { strategy: 'label', value: 'Attachment', fallbacks: [] },
    } as unknown as Step;
    expect(describeStep(t, upload)).toBe('Upload 2 files to field “Attachment”');
  });

  it('flags CSS-only locators as fragile', () => {
    expect(hasFragileLocator(click)).toBe(false);
    expect(hasFragileLocator(cssClick)).toBe(true);
  });
});

describe('StepList', () => {
  it('shows numbered steps with the fragile marker and backup count', () => {
    render(<StepList steps={[click, cssClick]} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('1 backup locator')).toBeTruthy();
    expect(screen.getAllByText('fragile')).toHaveLength(1);
  });

  it('decorates a failed step and offers its screenshot', () => {
    const failed: RunStepResource = {
      stepId: 'step-1',
      position: 0,
      status: RunStepStatus.Failed,
      errorKey: 'errors.run.locator_not_found',
      detail: null,
      hasEvidence: true,
      usedFallback: false,
    };
    const shown: string[] = [];
    render(
      <StepList
        steps={[click]}
        results={new Map([[failed.stepId, failed]])}
        onShowEvidence={(id) => shown.push(id)}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe(
      'The element could not be found on the page.',
    );
    screen.getByRole('button', { name: 'Show screenshot' }).click();
    expect(shown).toEqual(['step-1']);
  });
});
