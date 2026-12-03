import '../src/i18n/index.ts';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { RunStepStatus, type RunStepResource } from '@vibetesting/contracts';
import type { Step } from '@vibetesting/workflow-schema';
import { StepsView } from '../src/components/StepsView.tsx';
import { NODE_HEIGHT, NODE_WIDTH, layoutSteps } from '../src/lib/step-graph.ts';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

let counter = 0;
const id = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;
const locator = { strategy: 'role' as const, value: 'button', name: 'Go', fallbacks: [] };
const navigate = (): Step => ({ id: id(), enabled: true, type: 'navigate', url: '/' });
const click = (): Step => ({
  id: id(),
  enabled: true,
  type: 'click',
  target: locator,
  button: 'left',
  doubleClick: false,
});
const tab = (to: 'new' | 'previous'): Step => ({ id: id(), enabled: true, type: 'switchTab', to });

describe('layoutSteps', () => {
  it('stacks steps in order and links each to the next', () => {
    const steps = [navigate(), click(), click()];
    const { nodes, edges } = layoutSteps(steps);
    expect(nodes.map(({ y }) => y)).toEqual([0, 1, 2].map((n) => n * (NODE_HEIGHT + 46)));
    expect(new Set(nodes.map(({ lane }) => lane))).toEqual(new Set([0]));
    expect(edges.map(({ source, target }) => [source, target])).toEqual([
      [steps[0]?.id, steps[1]?.id],
      [steps[1]?.id, steps[2]?.id],
    ]);
  });

  it('puts the steps of another tab in their own column and returns to the first', () => {
    const steps = [navigate(), tab('new'), click(), tab('previous'), click()];
    const { nodes } = layoutSteps(steps);
    expect(nodes.map(({ lane }) => lane)).toEqual([0, 1, 1, 0, 0]);
    expect(nodes[2]?.x).toBe(NODE_WIDTH + 50);
  });

  it('handles an empty workflow and a stray "previous tab"', () => {
    expect(layoutSteps([])).toEqual({ nodes: [], edges: [] });
    expect(layoutSteps([tab('previous')]).nodes[0]?.lane).toBe(0);
  });
});

describe('StepsView', () => {
  beforeAll(() => {
    // React Flow measures its container; jsdom has no layout engine.
    class Observer {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = Observer as unknown as typeof ResizeObserver;
    globalThis.DOMMatrixReadOnly = class {
      m22 = 1;
    } as unknown as typeof DOMMatrixReadOnly;
    Object.defineProperties(HTMLElement.prototype, {
      offsetHeight: { configurable: true, get: () => 600 },
      offsetWidth: { configurable: true, get: () => 800 },
    });
  });

  const steps = [navigate(), click()];

  it('shows the list first and remembers the graph once chosen', () => {
    const { unmount } = render(<StepsView steps={steps} />);
    expect(screen.getByRole('list')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'List' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Graph' }));
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.getByRole('group', { name: 'Step graph' })).toBeTruthy();
    expect(localStorage.getItem('stepsView')).toBe('graph');
    unmount();

    render(<StepsView steps={steps} />);
    expect(screen.getByRole('button', { name: 'Graph' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('shows a step as a node with its run result and details when selected', () => {
    localStorage.setItem('stepsView', 'graph');
    const first = steps[0]!;
    const second = steps[1]!;
    const results = new Map<string, RunStepResource>([
      [
        first.id,
        {
          stepId: first.id,
          position: 0,
          status: RunStepStatus.Passed,
          errorKey: null,
          detail: null,
          hasEvidence: false,
          usedFallback: false,
        },
      ],
      [
        second.id,
        {
          stepId: second.id,
          position: 1,
          status: RunStepStatus.Failed,
          errorKey: 'errors.run.step_failed',
          detail: null,
          hasEvidence: false,
          usedFallback: false,
        },
      ],
    ]);
    render(<StepsView steps={steps} results={results} />);
    expect(screen.getByText('Passed')).toBeTruthy();
    expect(screen.getByText('Failed')).toBeTruthy();
    expect(screen.getByText(/Click a step in the graph/)).toBeTruthy();

    fireEvent.click(screen.getByText(/Click button “Go”|button “Go”/));
    // Only the selected step's card appears under the graph.
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByText(/Click a step in the graph/)).toBeNull();
  });
});
