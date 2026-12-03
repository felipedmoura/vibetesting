import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BrowserStatus,
  RecorderStatus,
  RpcMethod,
  environmentKindLabel,
  type FolderResource,
} from '@vibetesting/contracts';
import { Section } from '../../app/navigation.ts';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { FolderTree } from '../../components/FolderTree.tsx';
import { PromptDialog } from '../../components/PromptDialog.tsx';
import { folderPath } from '../../lib/folder-tree.ts';
import { FilterMenu } from '../../components/FilterMenu.tsx';
import { InfoTip } from '../../components/InfoTip.tsx';
import { SearchBox } from '../../components/SearchBox.tsx';
import { matchesQuery } from '../../lib/search.ts';
import { Field } from '../../components/Field.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import {
  engineRequest,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';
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
  const [folderDialog, setFolderDialog] = useState<
    { mode: 'create'; parent: FolderResource | null } | { mode: 'rename'; folder: FolderResource }
  >();
  const [deletingFolder, setDeletingFolder] = useState<FolderResource>();
  const [folderError, setFolderError] = useState<EngineRequestError>();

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

  const folders = useAsync(
    () =>
      project
        ? engineRequest(RpcMethod.FoldersList, { projectId: project.id })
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
  const searching = query.trim() !== '' || filterEnvironment !== '';
  const folderList = folders.data ?? [];

  /** Runs a folder or move request and reloads; failures are shown, not thrown. */
  async function folderAction(action: () => Promise<unknown>): Promise<boolean> {
    setFolderError(undefined);
    try {
      await action();
      folders.reload();
      workflows.reload();
      return true;
    } catch (caught) {
      setFolderError(toEngineRequestError(caught));
      return false;
    }
  }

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
          <ErrorBanner error={folderError && !folderDialog ? folderError : undefined} />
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
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <button
                  type="button"
                  className="button button-small"
                  disabled={!project}
                  onClick={() => {
                    setFolderError(undefined);
                    setFolderDialog({ mode: 'create', parent: null });
                  }}
                >
                  {t('folders.newFolder')}
                </button>
                {folderList.length > 0 && !searching ? (
                  <span className="faint">{t('folders.dropHint')}</span>
                ) : null}
              </div>
              {!searching && (folderList.length > 0 || shown.length > 0) ? (
                <FolderTree
                  folders={folderList}
                  workflows={shown}
                  selectedWorkflowId={selected?.id}
                  environmentName={environmentName}
                  onSelectWorkflow={setSelectedId}
                  onMoveWorkflow={(workflowId, folderId) =>
                    void folderAction(() =>
                      engineRequest(RpcMethod.WorkflowsUpdate, { id: workflowId, folderId }),
                    )
                  }
                  onMoveFolder={(id, parentId) =>
                    void folderAction(() =>
                      engineRequest(RpcMethod.FoldersUpdate, { id, parentId }),
                    )
                  }
                  onCreateFolder={(parentId) => {
                    setFolderError(undefined);
                    setFolderDialog({
                      mode: 'create',
                      parent: folderList.find(({ id }) => id === parentId) ?? null,
                    });
                  }}
                  onRenameFolder={(folder) => {
                    setFolderError(undefined);
                    setFolderDialog({ mode: 'rename', folder });
                  }}
                  onDeleteFolder={setDeletingFolder}
                />
              ) : null}
              <nav
                className="project-list"
                aria-label={t('workflows.title')}
                hidden={!searching && folderList.length + shown.length > 0}
              >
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
                      {folderPath(folderList, workflow.folderId).length > 0
                        ? `${folderPath(folderList, workflow.folderId).join(' / ')} · `
                        : ''}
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
                folders={folderList}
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

      <PromptDialog
        open={folderDialog !== undefined}
        title={
          folderDialog?.mode === 'rename' ? t('folders.renameTitle') : t('folders.createTitle')
        }
        label={t('folders.nameLabel')}
        placeholder={t('folders.namePlaceholder')}
        initialValue={folderDialog?.mode === 'rename' ? folderDialog.folder.name : ''}
        confirmLabel={folderDialog?.mode === 'rename' ? t('common.save') : t('folders.create')}
        errorKey={folderError?.issueFor('name') ?? folderError?.key}
        onCancel={() => setFolderDialog(undefined)}
        onConfirm={(name) => {
          const dialog = folderDialog;
          if (!dialog || !project) return;
          void folderAction(() =>
            dialog.mode === 'rename'
              ? engineRequest(RpcMethod.FoldersUpdate, { id: dialog.folder.id, name })
              : engineRequest(RpcMethod.FoldersCreate, {
                  projectId: project.id,
                  parentId: dialog.parent?.id ?? null,
                  name,
                }),
          ).then((ok) => {
            if (ok) setFolderDialog(undefined);
          });
        }}
      />
      <ConfirmDialog
        open={deletingFolder !== undefined}
        title={t('folders.deleteTitle')}
        confirmLabel={t('common.delete')}
        onConfirm={() => {
          const folder = deletingFolder;
          setDeletingFolder(undefined);
          if (folder) {
            void folderAction(() => engineRequest(RpcMethod.FoldersDelete, { id: folder.id }));
          }
        }}
        onCancel={() => setDeletingFolder(undefined)}
      >
        {t('folders.deleteBody', { name: deletingFolder?.name ?? '' })}
      </ConfirmDialog>
    </div>
  );
}
