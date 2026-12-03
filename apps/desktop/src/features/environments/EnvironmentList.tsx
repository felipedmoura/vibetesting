import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RpcMethod, type EnvironmentResource } from '@vibetesting/contracts';
import { FilterMenu } from '../../components/FilterMenu.tsx';
import { SearchBox } from '../../components/SearchBox.tsx';
import { matchesQuery } from '../../lib/search.ts';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { engineRequest } from '../../lib/engine-client.ts';
import { useAsync } from '../../lib/use-async.ts';
import { useRuntime } from '../browser/BrowserContext.tsx';
import { EnvironmentCard } from './EnvironmentCard.tsx';
import { EnvironmentForm } from './EnvironmentForm.tsx';

interface EnvironmentListProps {
  projectId: string;
  /** Called when the number of environments changed. */
  onCountChange: () => void;
}

export function EnvironmentList({ projectId, onCountChange }: EnvironmentListProps) {
  const { t } = useTranslation();
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const { environmentsVersion } = useRuntime();
  const { data, error, reload } = useAsync(
    () => engineRequest(RpcMethod.EnvironmentsList, { projectId }),
    [projectId, environmentsVersion],
  );

  const replace = (_updated: EnvironmentResource) => reload();
  const shown = (data ?? []).filter(
    (environment) =>
      (showArchived || environment.archivedAt === null) &&
      matchesQuery(query, environment.name, environment.baseUrl, environment.kind),
  );

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{t('environments.title')}</h2>
        {creating ? null : (
          <button type="button" className="button button-small" onClick={() => setCreating(true)}>
            {t('environments.new')}
          </button>
        )}
      </div>
      <div className="panel-body stack">
        <ErrorBanner error={error} />
        {data && data.length > 1 ? (
          <div className="toolbar">
            <SearchBox value={query} onChange={setQuery} placeholder={t('environments.search')} />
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
        ) : null}
        {creating ? (
          <div className="env-card env-details">
            <EnvironmentForm
              projectId={projectId}
              onSaved={() => {
                setCreating(false);
                reload();
                onCountChange();
              }}
              onCancel={() => setCreating(false)}
            />
          </div>
        ) : null}
        {data && data.length === 0 && !creating ? (
          <p className="faint" style={{ margin: 0 }}>
            {t('environments.empty')}
          </p>
        ) : null}
        <div>
          {shown.map((environment) => (
            <EnvironmentCard
              key={environment.id}
              environment={environment}
              onChange={replace}
              onDeleted={() => {
                reload();
                onCountChange();
              }}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
