import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArchivableKind, RpcMethod, type ProjectResource } from '@vibetesting/contracts';
import { Section } from '../../app/navigation.ts';
import { FilterMenu } from '../../components/FilterMenu.tsx';
import { SearchBox } from '../../components/SearchBox.tsx';
import { matchesQuery } from '../../lib/search.ts';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import {
  engineRequest,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';
import { formatDateTime } from '../../lib/format.ts';
import { useAsync } from '../../lib/use-async.ts';
import { EnvironmentList } from '../environments/EnvironmentList.tsx';
import { ProjectForm } from './ProjectForm.tsx';

type Mode = { kind: 'view' } | { kind: 'create' } | { kind: 'edit' };

interface ProjectsPageProps {
  /** Start with the creation form open (e.g. from the dashboard). */
  startCreating?: boolean;
  /** Select this project first (e.g. to edit one of its environments). */
  focusProjectId?: string | undefined;
  /** Used by the breadcrumbs to go back to another section. */
  onNavigate?: (section: Section) => void;
}

export function ProjectsPage({
  startCreating = false,
  focusProjectId,
  onNavigate,
}: ProjectsPageProps) {
  const { t, i18n } = useTranslation();
  const projects = useAsync(() => engineRequest(RpcMethod.ProjectsList), []);
  const [selectedId, setSelectedId] = useState<string | undefined>(focusProjectId);
  const [mode, setMode] = useState<Mode>({ kind: startCreating ? 'create' : 'view' });
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<EngineRequestError>();
  const [workflowCount, setWorkflowCount] = useState(0);
  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);

  const all = projects.data ?? [];
  const list = all.filter(
    (project) =>
      (showArchived || project.archivedAt === null || project.id === focusProjectId) &&
      matchesQuery(query, project.name, project.description),
  );
  const selected: ProjectResource | undefined =
    list.find((project) => project.id === selectedId) ?? list[0];

  async function setArchived(project: ProjectResource, archived: boolean) {
    try {
      await engineRequest(RpcMethod.ArchiveSet, {
        kind: ArchivableKind.Project,
        id: project.id,
        archived,
      });
      projects.reload();
    } catch (caught) {
      setError(toEngineRequestError(caught));
    }
  }

  async function saved(project: ProjectResource) {
    setMode({ kind: 'view' });
    setSelectedId(project.id);
    projects.reload();
  }

  /** Counts the workflows that would be deleted with the project, to warn before confirming. */
  async function askToRemove(project: ProjectResource) {
    try {
      setWorkflowCount(
        (await engineRequest(RpcMethod.WorkflowsList, { projectId: project.id })).length,
      );
    } catch {
      setWorkflowCount(0);
    }
    setConfirmingDelete(true);
  }

  async function remove(project: ProjectResource) {
    try {
      await engineRequest(RpcMethod.ProjectsDelete, { id: project.id });
      setSelectedId(undefined);
      projects.reload();
    } catch (caught) {
      setError(toEngineRequestError(caught));
    } finally {
      setConfirmingDelete(false);
    }
  }

  return (
    <div className="page">
      <PageHeader
        breadcrumbs={[
          ...(onNavigate
            ? [{ label: t('breadcrumbs.home'), onSelect: () => onNavigate(Section.Dashboard) }]
            : []),
          { label: t('nav.projects'), onSelect: () => setSelectedId(undefined) },
          ...(selected ? [{ label: selected.name }] : []),
        ]}
        title={t('projects.title')}
        description={t('projects.subtitle')}
        actions={
          <button
            type="button"
            className="button button-primary"
            onClick={() => setMode({ kind: 'create' })}
          >
            {t('projects.new')}
          </button>
        }
      />
      <ErrorBanner error={projects.error ?? error} />

      {mode.kind === 'create' ? (
        <ProjectForm
          onSaved={(project) => void saved(project)}
          onCancel={() => setMode({ kind: 'view' })}
        />
      ) : all.length === 0 && !projects.loading ? (
        <div className="empty">
          <h3>{t('projects.emptyTitle')}</h3>
          <p>{t('projects.emptyBody')}</p>
          <button
            type="button"
            className="button button-primary"
            onClick={() => setMode({ kind: 'create' })}
          >
            {t('projects.new')}
          </button>
        </div>
      ) : (
        <div className="split">
          <div className="stack">
            <div className="toolbar">
              <SearchBox value={query} onChange={setQuery} placeholder={t('projects.search')} />
              <FilterMenu activeCount={showArchived ? 1 : 0} onClear={() => setShowArchived(false)}>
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
            <nav className="project-list" aria-label={t('projects.title')}>
              {list.length === 0 ? <p className="faint">{t('common.noMatches')}</p> : null}
              {list.map((project) => (
                <button
                  key={project.id}
                  type="button"
                  className="project-card"
                  data-archived={project.archivedAt !== null}
                  aria-current={project.id === selected?.id}
                  onClick={() => {
                    setSelectedId(project.id);
                    setMode({ kind: 'view' });
                  }}
                >
                  <strong>{project.name}</strong>
                  {project.archivedAt ? (
                    <span className="tag tag-archived">{t('common.archived')}</span>
                  ) : null}
                  <span>
                    {t('projects.environmentCount', { count: project.environmentCount })} ·{' '}
                    {t('projects.updated', {
                      date: formatDateTime(project.updatedAt, i18n.language),
                    })}
                  </span>
                </button>
              ))}
            </nav>
          </div>

          {selected ? (
            <div className="stack" key={selected.id}>
              {mode.kind === 'edit' ? (
                <ProjectForm
                  project={selected}
                  onSaved={(project) => void saved(project)}
                  onCancel={() => setMode({ kind: 'view' })}
                />
              ) : (
                <section className="panel">
                  <div className="panel-head">
                    <h2 style={{ fontSize: 24 }}>{selected.name}</h2>
                    <div className="row">
                      <button
                        type="button"
                        className="button button-small"
                        onClick={() => setMode({ kind: 'edit' })}
                      >
                        {t('common.edit')}
                      </button>
                      <button
                        type="button"
                        className="button button-small"
                        onClick={() => void setArchived(selected, selected.archivedAt === null)}
                      >
                        {selected.archivedAt === null ? t('common.archive') : t('common.restore')}
                      </button>
                      <button
                        type="button"
                        className="button button-danger button-small"
                        onClick={() => void askToRemove(selected)}
                      >
                        {t('common.delete')}
                      </button>
                    </div>
                  </div>
                  <div className="panel-body">
                    <p className={selected.description ? 'muted' : 'faint'} style={{ margin: 0 }}>
                      {selected.description ?? t('projects.noDescription')}
                    </p>
                  </div>
                </section>
              )}
              <EnvironmentList projectId={selected.id} onCountChange={projects.reload} />
              <ConfirmDialog
                open={confirmingDelete}
                title={t('projects.deleteTitle')}
                confirmLabel={t('common.delete')}
                onConfirm={() => void remove(selected)}
                onCancel={() => setConfirmingDelete(false)}
              >
                {t('projects.deleteBody', { name: selected.name })}
                {workflowCount > 0 ? (
                  <strong className="delete-impact">
                    {' '}
                    {t('projects.deleteWorkflows', { count: workflowCount })}
                  </strong>
                ) : null}
              </ConfirmDialog>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
