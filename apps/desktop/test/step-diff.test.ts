import { describe, expect, it } from 'vitest';
import type { Step } from '@vibetesting/workflow-schema';
import { diffSteps } from '../src/lib/step-diff.ts';

const nav = (id: string, url: string) => ({ id, type: 'navigate', url, enabled: true }) as Step;

describe('diffSteps', () => {
  it('counts added, removed and changed steps by id', () => {
    const before = [nav('a', '/a'), nav('b', '/b'), nav('c', '/c')];
    const after = [nav('a', '/a'), nav('b', '/changed'), nav('d', '/d')];
    expect(diffSteps(before, after)).toEqual({ added: 1, removed: 1, changed: 1 });
  });

  it('reports no difference for identical lists, whatever their order', () => {
    const steps = [nav('a', '/a'), nav('b', '/b')];
    expect(diffSteps(steps, [...steps].reverse())).toEqual({ added: 0, removed: 0, changed: 0 });
  });
});
