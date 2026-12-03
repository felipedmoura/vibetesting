import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArchivableKind,
  BrowserStatus,
  RpcMethod,
  environmentKindLabel,
  type EnvironmentResource,
} from '@vibetesting/contracts';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import {
  engineRequest,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';
import { useRuntime } from '../browser/BrowserContext.tsx';
import { EnvironmentForm } from './EnvironmentForm.tsx';
import { VariablesEditor } from './VariablesEditor.tsx';

interface EnvironmentCardProps {
  environment: EnvironmentResource;
  onChange: (environment: EnvironmentResource) => void;
  onDeleted: (id: string) => void;
}

export function EnvironmentCard({ environment, onChange, onDeleted }: EnvironmentCardProps) {
  const { t } = useTranslation();
  const { browser, launch, close, editRequest } = useRuntime();
  // Opened for editing when the user came here from the blocked-navigation notice.
  const requested = editRequest?.environmentId === environment.id;
  const [expanded, setExpanded] = useState(requested);
  const [editing, setEditing] = useState(requested);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<EngineRequestError>();
  const [workflowCount, setWorkflowCount] = useState(0);

  const runningHere = browser?.session?.environmentId === environment.id;
  const canLaunch = browser?.status === BrowserStatus.Idle;

  /** Counts the workflows that would be deleted with the environment, to warn before confirming. */
  async function askToRemove() {
    try {
      const workflows = await engineRequest(RpcMethod.WorkflowsList, {
        projectId: environment.projectId,
      });
      setWorkflowCount(
        workflows.filter(({ environmentId }) => environmentId === environment.id).length,
      );
    } catch {
      setWorkflowCount(0);
    }
    setConfirming(true);
  }

  async function setArchived(archived: boolean) {
    try {
      await engineRequest(RpcMethod.ArchiveSet, {
        kind: ArchivableKind.Environment,
        id: environment.id,
        archived,
      });
      onChange({ ...environment, archivedAt: archived ? new Date().toISOString() : null });
    } catch (caught) {
      setError(toEngineRequestError(caught));
    }
  }

  async function remove() {
    try {
      await engineRequest(RpcMethod.EnvironmentsDelete, { id: environment.id });
      setConfirming(false);
      onDeleted(environment.id);
    } catch (caught) {
      setConfirming(false);
      setError(toEngineRequestError(caught));
    }
  }

  return (
    <article className="env-card">
      <div className="env-summary">
        <div className="stack" style={{ gap: 4 }}>
          <h3>
            {environment.name}
            <span className="tag" data-kind={environment.kind}>
              {t(environmentKindLabel(environment.kind))}
            </span>
            {environment.archivedAt ? (
              <span className="tag tag-archived">{t('common.archived')}</span>
            ) : null}
          </h3>
          <span className="env-url mono">{environment.baseUrl}</span>
        </div>
        <div className="row">
          <button
            type="button"
            className="button button-ghost button-small"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? t('environments.hideDetails') : t('environments.showDetails')}
          </button>
          {runningHere ? (
            <button type="button" className="button button-small" onClick={() => void close()}>
              {t('browser.close')}
            </button>
          ) : (
            <button
              type="button"
              className="button button-primary button-small"
              disabled={!canLaunch}
              title={canLaunch ? undefined : t('environments.openBrowserUnavailable')}
              onClick={() => void launch(environment.id)}
            >
              {t('environments.openBrowser')}
            </button>
          )}
        </div>
      </div>
      {expanded ? (
        <div className="env-details stack">
          {editing ? (
            <EnvironmentForm
              projectId={environment.projectId}
              environment={environment}
              onSaved={(updated) => {
                onChange(updated);
                setEditing(false);
              }}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="faint">
                {!environment.restrictNavigation
                  ? t('environments.navigationUnrestricted')
                  : environment.allowedDomains.length > 0
                    ? t('environments.allowedDomainsList', {
                        domains: environment.allowedDomains.join(', '),
                      })
                    : t('environments.onlyBaseHost')}
              </span>
              <div className="row">
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => setEditing(true)}
                >
                  {t('common.edit')}
                </button>
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => void setArchived(environment.archivedAt === null)}
                >
                  {environment.archivedAt === null ? t('common.archive') : t('common.restore')}
                </button>
                <button
                  type="button"
                  className="button button-danger button-small"
                  onClick={() => void askToRemove()}
                >
                  {t('common.delete')}
                </button>
              </div>
            </div>
          )}
          <VariablesEditor environment={environment} onChange={onChange} />
          <ErrorBanner error={error} />
        </div>
      ) : null}
      <ConfirmDialog
        open={confirming}
        title={t('environments.deleteTitle')}
        confirmLabel={t('common.delete')}
        onConfirm={() => void remove()}
        onCancel={() => setConfirming(false)}
      >
        {t('environments.deleteBody', { name: environment.name })}
        {workflowCount > 0 ? (
          <strong className="delete-impact">
            {' '}
            {t('environments.deleteWorkflows', { count: workflowCount })}
          </strong>
        ) : null}
      </ConfirmDialog>
    </article>
  );
}
