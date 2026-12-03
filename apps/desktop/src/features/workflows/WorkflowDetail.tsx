import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArchivableKind,
  EnvironmentKind,
  RpcMethod,
  RunStatus,
  runStatusLabel,
  type EnvironmentResource,
  type FolderResource,
  type WorkflowSummaryResource,
} from '@vibetesting/contracts';
import type { Step } from '@vibetesting/workflow-schema';
import type { StepShotSource } from '../../components/StepShot.tsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { Field } from '../../components/Field.tsx';
import { DatasetPanel } from './DatasetPanel.tsx';
import { FilterMenu } from '../../components/FilterMenu.tsx';
import { InfoTip } from '../../components/InfoTip.tsx';
import { SearchBox } from '../../components/SearchBox.tsx';
import { matchesQuery } from '../../lib/search.ts';
import { Limits, cleanLine } from '../../lib/input-filters.ts';
import { folderOptions, folderPath } from '../../lib/folder-tree.ts';
import { StepEditor } from './StepEditor.tsx';
import { StepsView } from '../../components/StepsView.tsx';
import {
  engineRequest,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';
import { formatDateTime } from '../../lib/format.ts';
import { useAsync } from '../../lib/use-async.ts';
import { useAutomation } from '../automation/AutomationContext.tsx';
import { RunView, runTones } from './RunView.tsx';

interface WorkflowDetailProps {
  workflow: WorkflowSummaryResource;
  /** Folders of the project, for the "move to" control. */
  folders?: readonly FolderResource[];
  environment: EnvironmentResource | undefined;
  onChanged: () => void;
  /** Variables of the environment changed (e.g. created from a page's form fields). */
  onEnvironmentChanged: () => void;
  onDeleted: () => void;
}

export function WorkflowDetail({
  workflow,
  folders = [],
  environment,
  onChanged,
  onEnvironmentChanged,
  onDeleted,
}: WorkflowDetailProps) {
  const { t, i18n } = useTranslation();
  const automation = useAutomation();
  const [headless, setHeadless] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(workflow.name);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmingProduction, setConfirmingProduction] = useState(false);
  const [error, setError] = useState<EngineRequestError>();
  const [editedSteps, setEditedSteps] = useState<Step[]>();
  const [saveError, setSaveError] = useState<EngineRequestError>();
  const [savingSteps, setSavingSteps] = useState(false);
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyStatus, setHistoryStatus] = useState('');
  const [tab, setTab] = useState<'steps' | 'data' | 'runs'>('steps');
  const [datasetUsed, setDatasetUsed] = useState(false);

  const full = useAsync(
    () => engineRequest(RpcMethod.WorkflowsGet, { id: workflow.id }),
    [workflow.id, workflow.latestVersion],
  );
  const dataset = useAsync(
    () => engineRequest(RpcMethod.WorkflowsDatasetGet, { id: workflow.id }),
    [workflow.id],
  );
  const history = useAsync(
    () => engineRequest(RpcMethod.RunsList, { workflowId: workflow.id }),
    [workflow.id, automation.runsVersion],
  );

  const current = automation.run?.workflowId === workflow.id ? automation.run : undefined;
  const running = automation.run?.status === RunStatus.Running;
  const steps = full.data?.workflow.steps ?? [];
  const stepShots = full.data?.stepShots;
  const shots = useMemo<StepShotSource | undefined>(
    () =>
      stepShots && stepShots.length > 0
        ? {
            has: (stepId) => stepShots.includes(stepId),
            load: (stepId) =>
              engineRequest(RpcMethod.WorkflowsStepShot, { workflowId: workflow.id, stepId }),
          }
        : undefined,
    [stepShots, workflow.id],
  );
  const visibleRuns = (history.data ?? []).filter(
    (summary) =>
      (historyStatus === '' || summary.status === historyStatus) &&
      matchesQuery(
        historyQuery,
        t(runStatusLabel(summary.status)),
        formatDateTime(summary.startedAt, i18n.language),
        t('runs.version', { version: summary.version }),
        summary.datasetRow === null ? '' : t('runs.row', { row: summary.datasetRow }),
      ),
  );
  const datasetRows = dataset.data?.rows.length ?? 0;
  // Dataset columns are variables too, so the editor and its checks accept them.
  const variableOptions = useMemo(() => {
    const own = environment?.variables ?? [];
    const extra = (dataset.data?.columns ?? [])
      .filter((column) => !own.some(({ name }) => name === column))
      .map((name) => ({ name, isSecret: false }));
    return [...own, ...extra];
  }, [environment, dataset.data]);
  const isProduction = environment?.kind === EnvironmentKind.Production;

  async function saveSteps() {
    if (!editedSteps) return;
    setSavingSteps(true);
    setSaveError(undefined);
    try {
      await engineRequest(RpcMethod.WorkflowsUpdate, { id: workflow.id, steps: editedSteps });
      setEditedSteps(undefined);
      onChanged();
    } catch (caught) {
      setSaveError(toEngineRequestError(caught));
    } finally {
      setSavingSteps(false);
    }
  }

  /** Starts a run and shows it: the Runs tab is where progress and results are. */
  function begin(useDataset: boolean) {
    setTab('runs');
    void automation.startRun(workflow.id, headless, useDataset);
  }

  function run() {
    setConfirmingProduction(false);
    begin(datasetUsed);
  }

  async function setArchived(archived: boolean) {
    try {
      await engineRequest(RpcMethod.ArchiveSet, {
        kind: ArchivableKind.Workflow,
        id: workflow.id,
        archived,
      });
      onChanged();
    } catch (caught) {
      setError(toEngineRequestError(caught));
    }
  }

  async function rename(event: FormEvent) {
    event.preventDefault();
    setError(undefined);
    try {
      await engineRequest(RpcMethod.WorkflowsUpdate, { id: workflow.id, name });
      setRenaming(false);
      onChanged();
    } catch (caught) {
      setError(toEngineRequestError(caught));
    }
  }

  /** Asks the engine for a Playwright test and hands it to the browser as a download. */
  async function exportTest() {
    setError(undefined);
    try {
      const { fileName, content } = await engineRequest(RpcMethod.WorkflowsExport, {
        id: workflow.id,
        format: 'playwright',
      });
      const url = URL.createObjectURL(new Blob([content], { type: 'text/plain' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.click();
      URL.revokeObjectURL(url);
    } catch (caught) {
      setError(toEngineRequestError(caught));
    }
  }

  async function remove() {
    try {
      await engineRequest(RpcMethod.WorkflowsDelete, { id: workflow.id });
      onDeleted();
    } catch (caught) {
      setError(toEngineRequestError(caught));
    } finally {
      setConfirmingDelete(false);
    }
  }

  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-head">
          {renaming ? (
            <form className="row" onSubmit={(event) => void rename(event)} noValidate>
              <Field label={t('workflows.name')} errorKey={error?.issueFor('name')}>
                {({ id, invalid, describedBy }) => (
                  <input
                    id={id}
                    className="input"
                    value={name}
                    maxLength={Limits.name}
                    onChange={(event) => setName(cleanLine(event.target.value))}
                    aria-invalid={invalid}
                    aria-describedby={describedBy}
                    autoFocus
                  />
                )}
              </Field>
              <button type="submit" className="button button-primary button-small">
                {t('common.save')}
              </button>
              <button
                type="button"
                className="button button-small"
                onClick={() => {
                  setRenaming(false);
                  setName(workflow.name);
                }}
              >
                {t('common.cancel')}
              </button>
            </form>
          ) : (
            <h2 style={{ fontSize: 24 }}>
              {workflow.name}
              {workflow.archivedAt ? (
                <span className="tag tag-archived">{t('common.archived')}</span>
              ) : null}
            </h2>
          )}
          <div className="row">
            <button
              type="button"
              className="button button-small"
              disabled={running || editedSteps !== undefined || full.data === undefined}
              onClick={() => setEditedSteps(full.data?.workflow.steps)}
            >
              {t('workflows.editSteps')}
            </button>
            <button
              type="button"
              className="button button-small"
              disabled={full.data === undefined}
              title={t('workflows.exportHint')}
              onClick={() => void exportTest()}
            >
              {t('workflows.export')}
            </button>
            <button
              type="button"
              className="button button-small"
              onClick={() => {
                setName(workflow.name);
                setRenaming(true);
              }}
            >
              {t('workflows.rename')}
            </button>
            <button
              type="button"
              className="button button-small"
              onClick={() => void setArchived(workflow.archivedAt === null)}
            >
              {workflow.archivedAt === null ? t('common.archive') : t('common.restore')}
            </button>
            <button
              type="button"
              className="button button-danger button-small"
              onClick={() => setConfirmingDelete(true)}
            >
              {t('common.delete')}
            </button>
          </div>
        </div>
        <div className="panel-body stack">
          <p className="faint" style={{ margin: 0 }}>
            {folderPath(folders, workflow.folderId).length > 0
              ? `${t('folders.path', { path: folderPath(folders, workflow.folderId).join(' / ') })} · `
              : ''}
            {environment ? `${environment.name} · ` : ''}
            {t('workflows.stepCount', { count: workflow.stepCount })} ·{' '}
            {t('workflows.version', { version: workflow.latestVersion })}
          </p>
          {folders.length > 0 ? (
            <label className="row" style={{ gap: 8 }}>
              <span>{t('folders.moveTo')}</span>
              <select
                className="input"
                style={{ width: 'auto' }}
                value={workflow.folderId ?? ''}
                onChange={(event) =>
                  void engineRequest(RpcMethod.WorkflowsUpdate, {
                    id: workflow.id,
                    folderId: event.target.value === '' ? null : event.target.value,
                  }).then(onChanged, (caught: unknown) => setError(toEngineRequestError(caught)))
                }
              >
                <option value="">{t('folders.root')}</option>
                {folderOptions(folders).map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
              <InfoTip text={t('folders.moveToTip')} />
            </label>
          ) : null}
          <ErrorBanner error={error?.issueFor('name') ? undefined : error} />
          <ErrorBanner error={automation.error} />
          <div className="row">
            <button
              type="button"
              className="button button-primary"
              disabled={
                running ||
                steps.length === 0 ||
                editedSteps !== undefined ||
                workflow.archivedAt !== null
              }
              title={workflow.archivedAt ? t('workflows.archivedCannotRun') : undefined}
              onClick={() => {
                setDatasetUsed(false);
                if (isProduction) setConfirmingProduction(true);
                else begin(false);
              }}
            >
              {t('runs.start')}
            </button>
            {datasetRows > 0 ? (
              <button
                type="button"
                className="button"
                disabled={running || steps.length === 0 || editedSteps !== undefined}
                onClick={() => {
                  setDatasetUsed(true);
                  if (isProduction) setConfirmingProduction(true);
                  else begin(true);
                }}
              >
                {t('dataset.run', { count: datasetRows })}
              </button>
            ) : null}
            <label className="row" style={{ gap: 8 }}>
              <input
                type="checkbox"
                checked={headless}
                onChange={(event) => setHeadless(event.target.checked)}
              />
              <span>{t('runs.headless')}</span>
            </label>
            {running && automation.run?.workflowId !== workflow.id ? (
              <span className="faint">{t('runs.otherInProgress')}</span>
            ) : null}
          </div>
          <div className="tabs" role="tablist" aria-label={workflow.name}>
            {(['steps', 'data', 'runs'] as const).map((name) => (
              <button
                key={name}
                type="button"
                role="tab"
                className="tab"
                aria-selected={tab === name}
                onClick={() => setTab(name)}
              >
                {t(`workflows.tabs.${name}`)}
              </button>
            ))}
          </div>
          {tab !== 'steps' ? null : editedSteps ? (
            <div className="stack">
              <StepEditor
                steps={editedSteps}
                variables={variableOptions}
                environment={environment}
                shots={shots}
                onEnvironmentChanged={onEnvironmentChanged}
                onChange={setEditedSteps}
              />
              <ErrorBanner error={saveError?.issues.length ? undefined : saveError} />
              {saveError?.issues.length ? (
                <ul className="warning-list" role="alert">
                  {saveError.issues.map((issue) => (
                    <li key={`${issue.path}:${issue.key}`} className="banner">
                      {issue.path.startsWith('steps.')
                        ? t('workflows.stepIssue', {
                            index: Number(issue.path.split('.')[1]) + 1,
                            message: t(issue.key),
                          })
                        : t(issue.key)}
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="row">
                <button
                  type="button"
                  className="button button-primary"
                  disabled={savingSteps}
                  onClick={() => void saveSteps()}
                >
                  {savingSteps ? t('common.saving') : t('workflows.saveSteps')}
                </button>
                <button
                  type="button"
                  className="button"
                  disabled={savingSteps}
                  onClick={() => {
                    setEditedSteps(undefined);
                    setSaveError(undefined);
                  }}
                >
                  {t('workflows.discardEdits')}
                </button>
              </div>
            </div>
          ) : steps.length > 0 ? (
            <StepsView
              steps={steps}
              {...(shots ? { shots } : {})}
              {...(environment
                ? {
                    pageFields: {
                      environment,
                      onApply: setEditedSteps,
                      onEnvironmentChanged,
                    },
                  }
                : {})}
            />
          ) : steps.length === 0 && !full.loading ? (
            <p className="faint" style={{ margin: 0 }}>
              {t('workflows.noSteps')}
            </p>
          ) : null}
        </div>
      </section>

      {tab === 'data' ? (
        <section className="panel">
          <div className="panel-head">
            <h2>{t('dataset.title')}</h2>
          </div>
          {dataset.data ? (
            <div className="panel-body">
              <DatasetPanel
                key={`${workflow.id}:${JSON.stringify(dataset.data)}`}
                workflowId={workflow.id}
                dataset={dataset.data}
                disabled={running}
                onSaved={() => dataset.reload()}
              />
            </div>
          ) : null}
        </section>
      ) : null}

      {tab === 'runs' && current ? (
        <RunView
          run={current}
          steps={steps}
          workflowName={workflow.name}
          environmentName={environment?.name ?? ''}
          onCancel={() => void automation.cancelRun()}
        />
      ) : null}

      {tab === 'runs' ? (
        <section className="panel">
          <div className="panel-head">
            <h2>{t('runs.history')}</h2>
          </div>
          <div className="panel-body stack">
            <ErrorBanner error={history.error} />
            {history.data && history.data.length > 1 ? (
              <div className="toolbar">
                <SearchBox
                  value={historyQuery}
                  onChange={setHistoryQuery}
                  placeholder={t('runs.search')}
                />
                <FilterMenu
                  activeCount={historyStatus === '' ? 0 : 1}
                  onClear={() => setHistoryStatus('')}
                >
                  <Field label={t('runs.statusFilter')}>
                    {({ id }) => (
                      <select
                        id={id}
                        className="input"
                        value={historyStatus}
                        onChange={(event) => setHistoryStatus(event.target.value)}
                      >
                        <option value="">{t('runs.allStatuses')}</option>
                        {Object.values(RunStatus).map((status) => (
                          <option key={status} value={status}>
                            {t(runStatusLabel(status))}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                </FilterMenu>
              </div>
            ) : null}
            {history.data && history.data.length === 0 ? (
              <p className="faint" style={{ margin: 0 }}>
                {t('runs.empty')}
              </p>
            ) : null}
            <ul className="run-history">
              {visibleRuns.map((summary) => (
                <li key={summary.id}>
                  <button
                    type="button"
                    className="button button-ghost button-small"
                    aria-current={summary.id === current?.id}
                    onClick={() =>
                      void engineRequest(RpcMethod.RunsGet, { id: summary.id }).then(
                        automation.showRun,
                        (caught: unknown) => setError(toEngineRequestError(caught)),
                      )
                    }
                  >
                    <span className="status" data-tone={runTones[summary.status]}>
                      {t(runStatusLabel(summary.status))}
                    </span>
                    <span>{formatDateTime(summary.startedAt, i18n.language)}</span>
                    <span className="faint">{t('runs.version', { version: summary.version })}</span>
                    {summary.datasetRow === null ? null : (
                      <span className="faint">{t('runs.row', { row: summary.datasetRow })}</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      <ConfirmDialog
        open={confirmingDelete}
        title={t('workflows.deleteTitle')}
        confirmLabel={t('common.delete')}
        onConfirm={() => void remove()}
        onCancel={() => setConfirmingDelete(false)}
      >
        {t('workflows.deleteBody', { name: workflow.name })}
      </ConfirmDialog>
      <ConfirmDialog
        open={confirmingProduction}
        title={t('runs.productionTitle')}
        confirmLabel={t('runs.start')}
        onConfirm={run}
        onCancel={() => setConfirmingProduction(false)}
      >
        {t('runs.productionBody', { name: environment?.name ?? '' })}
      </ConfirmDialog>
    </div>
  );
}
