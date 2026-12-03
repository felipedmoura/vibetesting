import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BrowserStatus,
  RecorderStatus,
  RpcMethod,
  environmentKindLabel,
} from '@vibetesting/contracts';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { Field } from '../../components/Field.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { engineRequest } from '../../lib/engine-client.ts';
import { formatDateTime } from '../../lib/format.ts';
import { useAsync } from '../../lib/use-async.ts';
import { useAutomation } from '../automation/AutomationContext.tsx';
import { useRuntime } from '../browser/BrowserContext.tsx';
import { AiBuilderPanel } from './AiBuilderPanel.tsx';
import { RecorderPanel } from './RecorderPanel.tsx';
import { SaveRecordingForm } from './SaveRecordingForm.tsx';
import { WorkflowDetail } from './WorkflowDetail.tsx';

export function WorkflowsPage() {
  const { t, i18n } = useTranslation();
  const automation = useAutomation();
  const { browser } = useRuntime();
  const projects = useAsync(() => engineRequest(RpcMethod.ProjectsList), []);
  const [projectId, setProjectId] = useState<string>();
  const [environmentId, setEnvironmentId] = useState<string>();
  const [selectedId, setSelectedId] = useState<string>();

  const project = projects.data?.find(({ id }) => id === projectId) ?? projects.data?.[0];
  const environments = useAsync(
    () =>
      project
        ? engineRequest(RpcMethod.EnvironmentsList, { projectId: project.id })
        : Promise.resolve([]),
    [project?.id],
  );
  const workflows = useAsync(
    () =>
      project
        ? engineRequest(RpcMethod.WorkflowsList, { projectId: project.id })
        : Promise.resolve([]),
    [project?.id],
  );

  const environment =
    environments.data?.find(({ id }) => id === environmentId) ?? environments.data?.[0];
  const selected = workflows.data?.find(({ id }) => id === selectedId);

  const recording = automation.recorder.status === RecorderStatus.Recording;
  const canRecord = Boolean(environment) && browser?.status === BrowserStatus.Idle && !recording;

  return (
    <div className="page">
      <PageHeader
        eyebrow={t('nav.recordings')}
        title={t('workflows.title')}
        description={t('workflows.subtitle')}
      />
      <ErrorBanner error={projects.error ?? environments.error ?? workflows.error} />
      <ErrorBanner error={automation.error} />

      {projects.data && projects.data.length === 0 ? (
        <div className="empty">
          <h3>{t('workflows.noProjectsTitle')}</h3>
          <p>{t('workflows.noProjectsBody')}</p>
        </div>
      ) : (
        <div className="stack">
          {recording ? (
            <RecorderPanel
              steps={automation.liveSteps}
              warnings={automation.liveWarnings}
              onStop={() => void automation.stopRecording()}
            />
          ) : automation.draft ? (
            <SaveRecordingForm
              draft={automation.draft}
              environment={environments.data?.find(
                ({ id }) => id === automation.draft?.environmentId,
              )}
              onEnvironmentChanged={environments.reload}
              onDiscard={automation.discardDraft}
              onSaved={(saved) => {
                automation.discardDraft();
                setProjectId(saved.projectId);
                setSelectedId(saved.id);
                workflows.reload();
              }}
            />
          ) : (
            <section className="panel">
              <div className="panel-body row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <Field label={t('workflows.project')}>
                  {({ id }) => (
                    <select
                      id={id}
                      className="input"
                      value={project?.id ?? ''}
                      onChange={(event) => {
                        setProjectId(event.target.value);
                        setEnvironmentId(undefined);
                        setSelectedId(undefined);
                      }}
                    >
                      {projects.data?.map(({ id: value, name }) => (
                        <option key={value} value={value}>
                          {name}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label={t('workflows.environment')}>
                  {({ id }) => (
                    <select
                      id={id}
                      className="input"
                      value={environment?.id ?? ''}
                      onChange={(event) => setEnvironmentId(event.target.value)}
                    >
                      {environments.data?.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} ({t(environmentKindLabel(item.kind))})
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <button
                  type="button"
                  className="button button-primary"
                  disabled={!canRecord}
                  title={
                    !environment
                      ? t('workflows.needEnvironment')
                      : canRecord
                        ? undefined
                        : t('workflows.browserBusy')
                  }
                  onClick={() => environment && void automation.startRecording(environment.id)}
                >
                  {t('recorder.start')}
                </button>
              </div>
            </section>
          )}

          {!recording && !automation.draft ? (
            <AiBuilderPanel
              key={environment?.id}
              environment={environment}
              onEnvironmentChanged={environments.reload}
              onSaved={(saved) => {
                setProjectId(saved.projectId);
                setSelectedId(saved.id);
                workflows.reload();
              }}
            />
          ) : null}

          <div className="split">
            <nav className="project-list" aria-label={t('workflows.title')}>
              {workflows.data?.length === 0 ? (
                <p className="faint">{t('workflows.empty')}</p>
              ) : null}
              {workflows.data?.map((workflow) => (
                <button
                  key={workflow.id}
                  type="button"
                  className="project-card"
                  aria-current={workflow.id === selected?.id}
                  onClick={() => setSelectedId(workflow.id)}
                >
                  <strong>{workflow.name}</strong>
                  <span>
                    {t('workflows.stepCount', { count: workflow.stepCount })} ·{' '}
                    {formatDateTime(workflow.updatedAt, i18n.language)}
                  </span>
                </button>
              ))}
            </nav>
            {selected ? (
              <WorkflowDetail
                key={selected.id}
                workflow={selected}
                environment={environments.data?.find(({ id }) => id === selected.environmentId)}
                onChanged={workflows.reload}
                onEnvironmentChanged={environments.reload}
                onDeleted={() => {
                  setSelectedId(undefined);
                  workflows.reload();
                }}
              />
            ) : (
              <p className="faint">{t('workflows.selectHint')}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
