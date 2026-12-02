import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RpcMethod, type EnvironmentResource } from '@vibetesting/contracts';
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
  const { environmentsVersion } = useRuntime();
  const { data, error, reload } = useAsync(
    () => engineRequest(RpcMethod.EnvironmentsList, { projectId }),
    [projectId, environmentsVersion],
  );

  const replace = (_updated: EnvironmentResource) => reload();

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
          {data?.map((environment) => (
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
