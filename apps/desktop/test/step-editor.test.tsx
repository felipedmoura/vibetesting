import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StepType, type Step } from '@vibetesting/workflow-schema';
import i18n from '../src/i18n/index.ts';
import { StepEditor } from '../src/features/workflows/StepEditor.tsx';

const click: Step = {
  id: 'c1',
  type: StepType.Click,
  enabled: true,
  button: 'left',
  doubleClick: false,
  target: { strategy: 'css', value: 'form > button', fallbacks: [] },
} as Step;

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

afterEach(cleanup);

describe('step editor', () => {
  it('marks a CSS locator as fragile and explains why', () => {
    render(<StepEditor steps={[click]} variables={[]} onChange={() => undefined} />);
    expect(screen.getByRole('tooltip').textContent).toContain('CSS selector');
  });

  it('lets the user write a locator that becomes the first choice', () => {
    const onChange = vi.fn();
    render(<StepEditor steps={[click]} variables={[]} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add my own locator' }));
    const use = screen.getByRole('button', { name: 'Use this locator' });
    expect(use).toHaveProperty('disabled', true);

    fireEvent.change(screen.getByLabelText('Find by'), { target: { value: 'testId' } });
    fireEvent.change(screen.getByLabelText('data-testid value'), {
      target: { value: 'send-button' },
    });
    fireEvent.click(use);

    const [next] = onChange.mock.calls[0]?.[0] as Step[];
    expect(next).toMatchObject({
      target: {
        strategy: 'testId',
        value: 'send-button',
        fallbacks: [{ strategy: 'css', value: 'form > button' }],
      },
    });
  });

  it('has a drag handle for every step', () => {
    render(<StepEditor steps={[click]} variables={[]} onChange={() => undefined} />);
    expect(screen.getByLabelText('Drag to reorder step 1')).toBeTruthy();
  });
});

describe('assertions in the step editor', () => {
  it('adds a check that reuses the locator of the step it follows and edits its expected text', () => {
    const onChange = vi.fn();
    render(<StepEditor steps={[click]} variables={[]} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('Kind of check'), { target: { value: 'text' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add check' }));

    const [, added] = onChange.mock.calls[0]?.[0] as Step[];
    expect(added).toMatchObject({
      type: 'assert',
      check: { kind: 'text', match: 'contains', target: { value: 'form > button' } },
    });
  });

  it('offers only page-level checks after a step without an element', () => {
    const navigate = { id: 'n1', type: StepType.Navigate, enabled: true, url: '/' } as Step;
    render(<StepEditor steps={[navigate]} variables={[]} onChange={() => undefined} />);
    const options = Array.from(
      (screen.getByLabelText('Kind of check') as HTMLSelectElement).options,
    ).map(({ value }) => value);
    expect(options).toEqual(['url', 'title', 'noFailedRequests']);
  });

  it('shows the expected and found values of a failed check', async () => {
    const { StepList } = await import('../src/components/StepList.tsx');
    const assertion = {
      id: 'a1',
      type: StepType.Assert,
      enabled: true,
      check: { kind: 'url', contains: '/done' },
    } as Step;
    render(
      <StepList
        steps={[assertion]}
        results={
          new Map([
            [
              'a1',
              {
                stepId: 'a1',
                position: 0,
                status: 'failed',
                errorKey: 'errors.run.assertion_failed',
                detail: { expected: 'URL contains /done', actual: 'http://x/' },
                hasEvidence: false,
                usedFallback: false,
              },
            ],
          ]) as never
        }
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain(
      'Expected URL contains /done; found http://x/.',
    );
  });
});
