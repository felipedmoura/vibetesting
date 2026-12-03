import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { runStepStatusLabel, type RunStepResource } from '@vibetesting/contracts';
import type { Step } from '@vibetesting/workflow-schema';
import { NODE_HEIGHT, NODE_WIDTH, layoutSteps, stepGlyph } from '../lib/step-graph.ts';
import { type Translate, describeStep, hasFragileLocator, isInFrame } from '../lib/step-summary.ts';

interface StepNodeData extends Record<string, unknown> {
  step: Step;
  index: number;
  result: RunStepResource | undefined;
  selected: boolean;
}

type StepNode = Node<StepNodeData, 'step'>;

function StepNodeView({ data }: NodeProps<StepNode>) {
  const { t } = useTranslation();
  const translate: Translate = (key, options) => t(key, { ...options });
  const { step, index, result, selected } = data;
  return (
    <div
      className="flow-node"
      data-status={result?.status}
      data-selected={selected || undefined}
      data-disabled={!step.enabled || undefined}
    >
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <span className="flow-glyph" aria-hidden="true">
        {stepGlyph[step.type]}
      </span>
      <span className="flow-body">
        <span className="flow-title">
          <span className="mono faint">{String(index + 1).padStart(2, '0')}</span>
          {hasFragileLocator(step) ? <span className="tag">{t('steps.fragile')}</span> : null}
          {isInFrame(step) ? <span className="tag">{t('steps.inFrame')}</span> : null}
          {result ? (
            <span className="step-status" data-status={result.status}>
              {t(runStepStatusLabel(result.status))}
            </span>
          ) : null}
        </span>
        <span className="flow-text">{describeStep(translate, step)}</span>
      </span>
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  );
}

const nodeTypes = { step: StepNodeView };

interface StepFlowProps {
  steps: readonly Step[];
  results?: ReadonlyMap<string, RunStepResource> | undefined;
  selectedId?: string | undefined;
  onSelect: (stepId: string) => void;
}

/** Keeps the whole graph in view as steps are added, and follows the running step. */
function FitOnChange({ count, activeId }: { count: number; activeId: string | undefined }) {
  const flow = useReactFlow();
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (activeId) void flow.fitView({ nodes: [{ id: activeId }], duration: 200, maxZoom: 1 });
      else void flow.fitView({ duration: 200, maxZoom: 1 });
    });
    return () => cancelAnimationFrame(frame);
  }, [flow, count, activeId]);
  return null;
}

function Flow({ steps, results, selectedId, onSelect }: StepFlowProps) {
  const { t } = useTranslation();
  const layout = useMemo(() => layoutSteps(steps), [steps]);

  const nodes = useMemo<StepNode[]>(
    () =>
      steps.map((step, index) => {
        const placed = layout.nodes[index];
        return {
          id: step.id,
          type: 'step',
          position: { x: placed?.x ?? 0, y: placed?.y ?? 0 },
          initialWidth: NODE_WIDTH,
          initialHeight: NODE_HEIGHT,
          draggable: false,
          data: { step, index, result: results?.get(step.id), selected: step.id === selectedId },
        };
      }),
    [steps, results, layout, selectedId],
  );

  const edges = useMemo<Edge[]>(
    () =>
      layout.edges.map((edge) => ({
        ...edge,
        type: 'smoothstep',
        markerEnd: { type: MarkerType.ArrowClosed },
      })),
    [layout],
  );

  // Follow the last step that has a result while a run is in progress.
  const activeId = useMemo(() => {
    if (!results || results.size === 0) return undefined;
    return [...steps].reverse().find((step) => results.has(step.id))?.id;
  }, [steps, results]);

  return (
    <div className="flow" role="group" aria-label={t('steps.graph.label')}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ maxZoom: 1 }}
        minZoom={0.2}
        maxZoom={1.5}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
        proOptions={{ hideAttribution: true }}
        onNodeClick={(_event, node) => onSelect(node.id)}
      >
        <Background gap={20} />
        <Controls showInteractive={false} />
        {steps.length > 12 ? <MiniMap pannable zoomable /> : null}
        <FitOnChange count={steps.length} activeId={activeId} />
      </ReactFlow>
    </div>
  );
}

/** The steps as a flow chart: top to bottom, one column per browser tab, coloured by run result. */
export function StepFlow(props: StepFlowProps) {
  return (
    <ReactFlowProvider>
      <Flow {...props} />
    </ReactFlowProvider>
  );
}
