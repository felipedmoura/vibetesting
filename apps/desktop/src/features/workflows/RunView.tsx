import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  RpcMethod,
  RunStatus,
  runStatusLabel,
  type RunRequestsResource,
  type RunResource,
} from '@vibetesting/contracts';
import type { Step } from '@vibetesting/workflow-schema';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { StatusLight } from '../../components/StatusLight.tsx';
import { StepsView } from '../../components/StepsView.tsx';
import {
  engineRequest,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';
import { formatDateTime } from '../../lib/format.ts';
import { buildRunReport } from '../../lib/run-report.ts';

interface RunViewProps {
  run: RunResource;
  steps: readonly Step[];
  /** Names shown in a saved report. */
  workflowName?: string;
  environmentName?: string;
  onCancel: () => void;
}

export const runTones = {
  [RunStatus.Running]: 'busy',
  [RunStatus.Passed]: 'ok',
  [RunStatus.Failed]: 'bad',
  [RunStatus.Cancelled]: 'off',
} as const;

/** Requests the browser made during a run, loaded when the user opens the section. */
function NetworkSection({ runId }: { runId: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<RunRequestsResource>();
  const [error, setError] = useState<EngineRequestError>();

  async function toggle() {
    setOpen(!open);
    if (open || data) return;
    setError(undefined);
    try {
      setData(await engineRequest(RpcMethod.RunsRequests, { id: runId }));
    } catch (caught) {
      setError(toEngineRequestError(caught));
    }
  }

  const failed = data?.requests.filter((request) => request.failed) ?? [];
  const shown = data ? [...failed, ...data.requests.filter((request) => !request.failed)] : [];

  return (
    <div className="stack">
      <button
        type="button"
        className="button button-small"
        style={{ alignSelf: 'flex-start' }}
        aria-expanded={open}
        onClick={() => void toggle()}
      >
        {open ? t('runs.network.hide') : t('runs.network.show')}
      </button>
      {open ? (
        <div className="stack">
          <ErrorBanner error={error} />
          {data ? (
            <>
              <p className="muted" style={{ margin: 0 }} role="status">
                {t('runs.network.summary', { total: data.requests.length, failed: failed.length })}
                {data.dropped > 0 ? ` ${t('runs.network.dropped', { count: data.dropped })}` : ''}
              </p>
              {shown.length === 0 ? null : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('runs.network.method')}</th>
                      <th>{t('runs.network.address')}</th>
                      <th>{t('runs.network.status')}</th>
                      <th>{t('runs.network.time')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((request, index) => (
                      <tr key={index} data-failed={request.failed || undefined}>
                        <td className="mono">{request.method}</td>
                        <td className="mono" style={{ wordBreak: 'break-all' }}>
                          {request.url}
                        </td>
                        <td className="mono">{request.status ?? t('runs.network.noResponse')}</td>
                        <td className="mono">
                          {request.durationMs === null ? '—' : `${request.durationMs} ms`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** One run: live progress while running, step results and failure screenshot afterwards. */
export function RunView({
  run,
  steps,
  workflowName = '',
  environmentName = '',
  onCancel,
}: RunViewProps) {
  const { t, i18n } = useTranslation();
  const [evidence, setEvidence] = useState<{ stepId: string; src: string }>();
  const [error, setError] = useState<EngineRequestError>();
  const results = useMemo(() => new Map(run.steps.map((step) => [step.stepId, step])), [run.steps]);

  const [saving, setSaving] = useState(false);

  /** Builds the report from the stored run and hands it to the browser as a download. */
  async function saveReport() {
    setSaving(true);
    setError(undefined);
    try {
      const { requests, dropped } = await engineRequest(RpcMethod.RunsRequests, { id: run.id });
      const screenshots = new Map<string, string>();
      for (const step of run.steps) {
        if (!step.hasEvidence) continue;
        const { mimeType, dataBase64 } = await engineRequest(RpcMethod.RunsEvidence, {
          runId: run.id,
          stepId: step.stepId,
        });
        screenshots.set(step.stepId, `data:${mimeType};base64,${dataBase64}`);
      }
      const html = buildRunReport({
        t: (key, options) => t(key, { ...options }),
        language: i18n.language,
        workflowName,
        environmentName,
        run,
        steps,
        requests,
        droppedRequests: dropped,
        screenshots,
      });
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `report-${run.id.slice(0, 8)}.html`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (caught) {
      setError(toEngineRequestError(caught));
    } finally {
      setSaving(false);
    }
  }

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
            {run.datasetRow === null ? '' : ` · ${t('runs.row', { row: run.datasetRow })}`}
          </span>
          {run.status !== RunStatus.Running ? (
            <button
              type="button"
              className="button button-small"
              disabled={saving}
              onClick={() => void saveReport()}
            >
              {saving ? t('report.saving') : t('report.save')}
            </button>
          ) : null}
          {run.status === RunStatus.Running ? (
            <button type="button" className="button button-small" onClick={onCancel}>
              {t('runs.cancel')}
            </button>
          ) : null}
        </div>
      </div>
      <div className="panel-body stack">
        <ErrorBanner error={error} />
        <StepsView
          steps={steps}
          results={results}
          onShowEvidence={(stepId) => void showEvidence(stepId)}
        />
        {run.status !== RunStatus.Running ? <NetworkSection runId={run.id} /> : null}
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
