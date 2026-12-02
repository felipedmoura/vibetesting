import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RpcMethod, RunStatus, runStatusLabel, type RunResource } from '@vibetesting/contracts';
import type { Step } from '@vibetesting/workflow-schema';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { StatusLight } from '../../components/StatusLight.tsx';
import { StepList } from '../../components/StepList.tsx';
import {
  engineRequest,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';
import { formatDateTime } from '../../lib/format.ts';

interface RunViewProps {
  run: RunResource;
  steps: readonly Step[];
  onCancel: () => void;
}

export const runTones = {
  [RunStatus.Running]: 'busy',
  [RunStatus.Passed]: 'ok',
  [RunStatus.Failed]: 'bad',
  [RunStatus.Cancelled]: 'off',
} as const;

/** One run: live progress while running, step results and failure screenshot afterwards. */
export function RunView({ run, steps, onCancel }: RunViewProps) {
  const { t, i18n } = useTranslation();
  const [evidence, setEvidence] = useState<{ stepId: string; src: string }>();
  const [error, setError] = useState<EngineRequestError>();
  const results = useMemo(() => new Map(run.steps.map((step) => [step.stepId, step])), [run.steps]);

  async function showEvidence(stepId: string) {
    setError(undefined);
    try {
      const { mimeType, dataBase64 } = await engineRequest(RpcMethod.RunsEvidence, {
        runId: run.id,
        stepId,
      });
      setEvidence({ stepId, src: `data:${mimeType};base64,${dataBase64}` });
    } catch (caught) {
      setError(toEngineRequestError(caught));
    }
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>
          <StatusLight tone={runTones[run.status]} label={t(runStatusLabel(run.status))} />
        </h2>
        <div className="row">
          <span className="faint">
            {t('runs.startedAt', { date: formatDateTime(run.startedAt, i18n.language) })} ·{' '}
            {t('runs.version', { version: run.version })}
          </span>
          {run.status === RunStatus.Running ? (
            <button type="button" className="button button-small" onClick={onCancel}>
              {t('runs.cancel')}
            </button>
          ) : null}
        </div>
      </div>
      <div className="panel-body stack">
        <ErrorBanner error={error} />
        <StepList
          steps={steps}
          results={results}
          onShowEvidence={(stepId) => void showEvidence(stepId)}
        />
        {evidence ? (
          <figure className="evidence">
            <img src={evidence.src} alt={t('runs.screenshotAlt')} />
            <figcaption className="faint">{t('runs.screenshotCaption')}</figcaption>
          </figure>
        ) : null}
      </div>
    </section>
  );
}
