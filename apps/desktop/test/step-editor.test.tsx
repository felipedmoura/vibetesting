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
