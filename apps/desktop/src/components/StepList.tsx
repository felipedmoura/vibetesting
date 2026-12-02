import { useTranslation } from 'react-i18next';
import { RunStepStatus, runStepStatusLabel, type RunStepResource } from '@vibetesting/contracts';
import type { Step } from '@vibetesting/workflow-schema';
import {
  type Translate,
  fallbackCount,
  describeStep,
  hasFragileLocator,
} from '../lib/step-summary.ts';

interface StepListProps {
  steps: readonly Step[];
  /** Outcome of each step in a run, keyed by step id. */
  results?: ReadonlyMap<string, RunStepResource>;
  /** Called for a failed step that has a screenshot. */
  onShowEvidence?: (stepId: string) => void;
}

/** Read-only list of workflow steps, optionally decorated with a run's results. */
export function StepList({ steps, results, onShowEvidence }: StepListProps) {
  const { t } = useTranslation();
  const translate: Translate = (key, options) => t(key, { ...options });

  return (
    <ol className="step-list">
      {steps.map((step, index) => {
        const result = results?.get(step.id);
        const fallbacks = fallbackCount(step);
        return (
          <li key={step.id} data-status={result?.status} data-disabled={!step.enabled || undefined}>
            <span className="step-index mono">{String(index + 1).padStart(2, '0')}</span>
            <div className="step-main">
              <span className="step-text">{describeStep(translate, step)}</span>
              <span className="step-notes">
                {hasFragileLocator(step) ? (
                  <span className="tag" data-kind="staging" title={t('steps.fragileHint')}>
                    {t('steps.fragile')}
                  </span>
                ) : null}
                {fallbacks > 0 ? (
                  <span className="faint">{t('steps.fallbacks', { count: fallbacks })}</span>
                ) : null}
                {!step.enabled ? <span className="faint">{t('steps.disabled')}</span> : null}
              </span>
              {result?.status === RunStepStatus.Failed && result.errorKey ? (
                <span className="step-error" role="alert">
                  {t(result.errorKey, { defaultValue: t('errors.run.step_failed') })}
                </span>
              ) : null}
              {result?.status === RunStepStatus.Passed && result.usedFallback ? (
                <span className="step-warning">{t('runs.fallbackUsed')}</span>
              ) : null}
              {result?.hasEvidence && onShowEvidence ? (
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => onShowEvidence(step.id)}
                >
                  {t('runs.showScreenshot')}
                </button>
              ) : null}
            </div>
            {result ? (
              <span className="step-status" data-status={result.status}>
                {t(runStepStatusLabel(result.status))}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
