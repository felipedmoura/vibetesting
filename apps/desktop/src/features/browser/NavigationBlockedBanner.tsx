import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BrowserStatus, RpcMethod } from '@vibetesting/contracts';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import {
  engineRequest,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';
import { useRuntime } from './BrowserContext.tsx';

/**
 * Explains a blocked navigation (the browser itself only shows a bare error
 * page) and offers to fix the environment without leaving the current screen.
 * The engine reads the environment on every navigation, so the fix applies to
 * the open session: the user only reloads the page.
 */
export function NavigationBlockedBanner() {
  const { t } = useTranslation();
  const { blocked, browser, dismissBlocked, bumpEnvironments, requestEnvironmentEdit } =
    useRuntime();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<EngineRequestError>();

  if (!blocked) return null;

  async function fix(change: 'allow' | 'unrestrict') {
    if (!blocked) return;
    setBusy(true);
    setError(undefined);
    try {
      const environments = await engineRequest(RpcMethod.EnvironmentsList, {
        projectId: blocked.projectId,
      });
      const environment = environments.find(({ id }) => id === blocked.environmentId);
      if (!environment) return;
      await engineRequest(RpcMethod.EnvironmentsUpdate, {
        id: environment.id,
        ...(change === 'allow'
          ? { allowedDomains: [...environment.allowedDomains, blocked.host] }
          : { restrictNavigation: false }),
      });
      bumpEnvironments();
      setSaved(true);
    } catch (caught) {
      setError(toEngineRequestError(caught));
    } finally {
      setBusy(false);
    }
  }

  function close() {
    setSaved(false);
    setError(undefined);
    dismissBlocked();
  }

  return (
    <div className="banner banner-warning blocked-banner" role="alert">
      <div className="stack" style={{ gap: 6, flex: 1 }}>
        <strong>{t('navigationBlocked.title')}</strong>
        {saved ? (
          <span>
            {browser?.status === BrowserStatus.Running
              ? t('navigationBlocked.saved')
              : t('navigationBlocked.savedClosed')}
          </span>
        ) : (
          <>
            <span>
              {t('navigationBlocked.body', {
                host: blocked.host,
                environment: blocked.environmentName,
              })}
            </span>
            <div className="row">
              <button
                type="button"
                className="button button-small button-primary"
                disabled={busy}
                onClick={() => void fix('allow')}
              >
                {t('navigationBlocked.allow', { host: blocked.host })}
              </button>
              <button
                type="button"
                className="button button-small"
                disabled={busy}
                onClick={() => void fix('unrestrict')}
              >
                {t('navigationBlocked.unrestrict')}
              </button>
              <button
                type="button"
                className="button button-small button-ghost"
                onClick={() => {
                  requestEnvironmentEdit({
                    projectId: blocked.projectId,
                    environmentId: blocked.environmentId,
                  });
                  dismissBlocked();
                }}
              >
                {t('navigationBlocked.editEnvironment')}
              </button>
            </div>
          </>
        )}
        <ErrorBanner error={error} />
      </div>
      <button type="button" className="button button-ghost button-small" onClick={close}>
        {saved ? t('navigationBlocked.close') : t('navigationBlocked.dismiss')}
      </button>
    </div>
  );
}
