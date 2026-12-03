import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EnvironmentResource } from '@vibetesting/contracts';
import { RunStepStatus, runStepStatusLabel, type RunStepResource } from '@vibetesting/contracts';
import { StepType, type Step } from '@vibetesting/workflow-schema';
import { PageFieldsPanel } from '../features/workflows/PageFieldsPanel.tsx';
import { FragileBadge } from './FragileBadge.tsx';
import { StepShot, type StepShotSource } from './StepShot.tsx';
import {
  type Translate,
  fallbackCount,
  describeStep,
  hasFragileLocator,
  isInFrame,
} from '../lib/step-summary.ts';

interface StepListProps {
  steps: readonly Step[];
  /** Show only this step (its number still counts the whole list). */
  only?: string;
  /** Outcome of each step in a run, keyed by step id. */
  results?: ReadonlyMap<string, RunStepResource>;
  /** Called for a failed step that has a screenshot. */
  onShowEvidence?: (stepId: string) => void;
  /** When given, steps recorded with a screenshot can show it. */
  shots?: StepShotSource;
  /** When given, "Open" steps can be expanded to list the page's form fields. */
  pageFields?: {
    environment: EnvironmentResource;
    onApply: (steps: Step[]) => void;
    onEnvironmentChanged: () => void;
  };
}

/** Read-only list of workflow steps, optionally decorated with a run's results. */
export function StepList({
  steps,
  only,
  results,
  onShowEvidence,
  pageFields,
  shots,
}: StepListProps) {
  const { t } = useTranslation();
  const translate: Translate = (key, options) => t(key, { ...options });
  const [expanded, setExpanded] = useState<string>();

  return (
    <ol className="step-list">
      {steps.map((step, index) => {
        if (only !== undefined && step.id !== only) return null;
        const result = results?.get(step.id);
        const fallbacks = fallbackCount(step);
        return (
          <li key={step.id} data-status={result?.status} data-disabled={!step.enabled || undefined}>
            <span className="step-index mono">{String(index + 1).padStart(2, '0')}</span>
            <div className="step-main">
              <span className="step-text">{describeStep(translate, step)}</span>
              <span className="step-notes">
                {hasFragileLocator(step) ? <FragileBadge /> : null}
                {isInFrame(step) ? <span className="tag">{t('steps.inFrame')}</span> : null}
                {fallbacks > 0 ? (
                  <span className="faint">{t('steps.fallbacks', { count: fallbacks })}</span>
                ) : null}
                {!step.enabled ? <span className="faint">{t('steps.disabled')}</span> : null}
              </span>
              {shots ? <StepShot stepId={step.id} source={shots} /> : null}
              {pageFields && step.type === StepType.Navigate ? (
                <button
                  type="button"
                  className="button button-small"
                  aria-expanded={expanded === step.id}
                  onClick={() => setExpanded(expanded === step.id ? undefined : step.id)}
                >
                  {expanded === step.id ? t('pageFields.hide') : t('pageFields.open')}
                </button>
              ) : null}
              {pageFields && step.type === StepType.Navigate && expanded === step.id ? (
                <PageFieldsPanel
                  environment={pageFields.environment}
                  steps={steps}
                  index={index}
                  onApply={(next) => {
                    setExpanded(undefined);
                    pageFields.onApply(next);
                  }}
                  onEnvironmentChanged={pageFields.onEnvironmentChanged}
                />
              ) : null}
              {result?.status === RunStepStatus.Failed && result.errorKey ? (
                <span className="step-error" role="alert">
                  {t(result.errorKey, { defaultValue: t('errors.run.step_failed') })}
                  {result.detail
                    ? ` ${t('runs.assertionDetail', {
                        expected: result.detail.expected,
                        actual: result.detail.actual,
                      })}`
                    : ''}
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
