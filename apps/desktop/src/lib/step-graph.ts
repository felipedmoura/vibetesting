import { StepType, type Step } from '@vibetesting/workflow-schema';

export const NODE_WIDTH = 250;
export const NODE_HEIGHT = 74;
const GAP_X = 50;
const GAP_Y = 46;

export interface GraphNode {
  id: string;
  /** 0-based position in the workflow. */
  index: number;
  /** Browser tab the step acts on: 0 is the first one, a new tab opens the next lane. */
  lane: number;
  x: number;
  y: number;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
}

/** A short symbol for each kind of step, shown on its node. */
export const stepGlyph: Record<StepType, string> = {
  [StepType.Navigate]: '→',
  [StepType.Click]: '◉',
  [StepType.Fill]: '✎',
  [StepType.Select]: '▾',
  [StepType.Check]: '☑',
  [StepType.Press]: '⌨',
  [StepType.Hover]: '⌖',
  [StepType.Upload]: '⇪',
  [StepType.Drag]: '⇄',
  [StepType.WaitFor]: '◔',
  [StepType.SwitchTab]: '⧉',
  [StepType.Assert]: '✓',
};

/**
 * Places the steps top to bottom in execution order. Steps in another browser tab sit in
 * their own column: a "new tab" step moves to the next column, "previous tab" back.
 */
export function layoutSteps(steps: readonly Step[]): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const tabs: number[] = [];
  let lane = 0;
  let widest = 0;
  const nodes = steps.map((step, index): GraphNode => {
    if (step.enabled && step.type === StepType.SwitchTab) {
      if (step.to === 'new') {
        tabs.push(lane);
        widest += 1;
        lane = widest;
      } else {
        lane = tabs.pop() ?? lane;
      }
    }
    return {
      id: step.id,
      index,
      lane,
      x: lane * (NODE_WIDTH + GAP_X),
      y: index * (NODE_HEIGHT + GAP_Y),
    };
  });
  const edges = nodes.slice(1).map((node, position): GraphEdge => {
    const source = nodes[position]?.id ?? '';
    return { id: `${source}>${node.id}`, source, target: node.id };
  });
  return { nodes, edges };
}
