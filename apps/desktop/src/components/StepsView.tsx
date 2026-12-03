import { useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { StepFlow } from './StepFlow.tsx';
import { StepList } from './StepList.tsx';

type StepsViewProps = ComponentProps<typeof StepList>;

const STORAGE_KEY = 'stepsView';
type Mode = 'list' | 'graph';

function storedMode(): Mode {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'graph' ? 'graph' : 'list';
  } catch {
    return 'list';
  }
}

/**
 * The steps of a recording as a list or a graph, with the choice remembered. In the graph,
 * clicking a step shows its details (screenshot, result, page fields) under the chart.
 */
export function StepsView(props: StepsViewProps) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>(storedMode);
  const [selectedId, setSelectedId] = useState<string>();

  function choose(next: Mode) {
    setMode(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // The choice just is not remembered.
    }
  }

  const selected = props.steps.find((step) => step.id === selectedId);

  return (
    <div className="stack">
      <div className="segmented" role="toolbar" aria-label={t('steps.graph.view')}>
        {(['list', 'graph'] as const).map((name) => (
          <button
            key={name}
            type="button"
            className="segment"
            aria-pressed={mode === name}
            onClick={() => choose(name)}
          >
            {t(`steps.graph.${name}`)}
          </button>
        ))}
      </div>
      {mode === 'list' ? (
        <StepList {...props} />
      ) : (
        <>
          <StepFlow
            steps={props.steps}
            results={props.results}
            selectedId={selected?.id}
            onSelect={setSelectedId}
          />
          {selected ? (
            <StepList {...props} only={selected.id} />
          ) : props.steps.length > 0 ? (
            <p className="faint" style={{ margin: 0 }}>
              {t('steps.graph.selectHint')}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
