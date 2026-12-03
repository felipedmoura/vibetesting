import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BrowserStatus,
  RecorderStatus,
  RpcMethod,
  environmentKindLabel,
} from '@vibetesting/contracts';
import { Section } from '../../app/navigation.ts';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { FilterMenu } from '../../components/FilterMenu.tsx';
import { InfoTip } from '../../components/InfoTip.tsx';
import { SearchBox } from '../../components/SearchBox.tsx';
import { matchesQuery } from '../../lib/search.ts';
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

interface WorkflowsPageProps {
  /** Used by the breadcrumbs to go back to another section. */
  onNavigate?: (section: Section) => void;
}

export function WorkflowsPage({ onNavigate }: WorkflowsPageProps) {
  const { t, i18n } = useTranslation();
  const automation = useAutomation();
  const { browser } = useRuntime();
  const projects = useAsync(() => engineRequest(RpcMethod.ProjectsList), []);
  const [projectId, setProjectId] = useState<string>();
  const [environmentId, setEnvironmentId] = useState<string>();
  const [selectedId, setSelectedId] = useState<string>();
  const [query, setQuery] = useState('');
  const [filterEnvironment, setFilterEnvironment] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);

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
  const environmentName = (id: string) =>
    environments.data?.find((item) => item.id === id)?.name ?? '';
  const shown = (workflows.data ?? []).filter(
    (workflow) =>
      (showArchived || workflow.archivedAt === null || workflow.id === selectedId) &&
      (filterEnvironment === '' || workflow.environmentId === filterEnvironment) &&
      matchesQuery(query, workflow.name, environmentName(workflow.environmentId)),
  );
  const activeFilters = (showArchived ? 1 : 0) + (filterEnvironment === '' ? 0 : 1);

  const recording = automation.recorder.status === RecorderStatus.Recording;
  const canRecord = Boolean(environment) && browser?.status === BrowserStatus.Idle && !recording;

  return (
    <div className="page">
      <PageHeader
        breadcrumbs={[
          ...(onNavigate
            ? [{ label: t('breadcrumbs.home'), onSelect: () => onNavigate(Section.Dashboard) }]
            : []),
          { label: t('nav.recordings'), onSelect: () => setSelectedId(undefined) },
          ...(project ? [{ label: project.name, onSelect: () => setSelectedId(undefined) }] : []),
          ...(selected ? [{ label: selected.name }] : []),
        ]}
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
                <Field label={t('workflows.project')} tip={t('workflows.projectTip')}>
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
                <Field label={t('workflows.environment')} tip={t('workflows.environmentTip')}>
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
                <InfoTip text={t('recorder.startTip')} />
                <button
                  type="button"
                  className="button"
                  aria-expanded={aiOpen}
                  onClick={() => setAiOpen(!aiOpen)}
                >
                  {t('workflows.buildWithAi')}
                </button>
              </div>
            </section>
          )}

          {!recording && !automation.draft && aiOpen ? (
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
            <div className="stack">
              <div className="toolbar">
                <SearchBox value={query} onChange={setQuery} placeholder={t('workflows.search')} />
                <FilterMenu
                  activeCount={activeFilters}
                  onClear={() => {
                    setShowArchived(false);
                    setFilterEnvironment('');
                  }}
                >
                  <Field label={t('workflows.environment')}>
                    {({ id }) => (
                      <select
                        id={id}
                        className="input"
                        value={filterEnvironment}
                        onChange={(event) => setFilterEnvironment(event.target.value)}
                      >
                        <option value="">{t('workflows.allEnvironments')}</option>
                        {environments.data?.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                  <label className="row" style={{ gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={showArchived}
                      onChange={(event) => setShowArchived(event.target.checked)}
                    />
                    <span>{t('common.showArchived')}</span>
                  </label>
                </FilterMenu>
              </div>
              <nav className="project-list" aria-label={t('workflows.title')}>
                {workflows.data?.length === 0 ? (
                  <p className="faint">{t('workflows.empty')}</p>
                ) : workflows.data && shown.length === 0 ? (
                  <p className="faint">{t('common.noMatches')}</p>
                ) : null}
                {shown.map((workflow) => (
                  <button
                    key={workflow.id}
                    type="button"
                    className="project-card"
                    data-archived={workflow.archivedAt !== null}
                    aria-current={workflow.id === selected?.id}
                    onClick={() => setSelectedId(workflow.id)}
                  >
                    <strong>{workflow.name}</strong>
                    {workflow.archivedAt ? (
                      <span className="tag tag-archived">{t('common.archived')}</span>
                    ) : null}
                    <span>
                      {environmentName(workflow.environmentId)} ·{' '}
                      {t('workflows.stepCount', { count: workflow.stepCount })} ·{' '}
                      {formatDateTime(workflow.updatedAt, i18n.language)}
                    </span>
                  </button>
                ))}
              </nav>
            </div>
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
