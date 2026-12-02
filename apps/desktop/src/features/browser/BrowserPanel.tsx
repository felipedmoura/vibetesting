import { useTranslation } from 'react-i18next';
import { BrowserStatus, browserStatusLabel } from '@vibetesting/contracts';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { StatusLight, type StatusTone } from '../../components/StatusLight.tsx';
import { useRuntime } from './BrowserContext.tsx';

const tones: Record<BrowserStatus, StatusTone> = {
  [BrowserStatus.NotInstalled]: 'bad',
  [BrowserStatus.Installing]: 'busy',
  [BrowserStatus.Idle]: 'ok',
  [BrowserStatus.Launching]: 'busy',
  [BrowserStatus.Running]: 'live',
};

export function browserTone(status: BrowserStatus | undefined): StatusTone {
  return status ? tones[status] : 'off';
}

/** Install / status / close controls for the managed Chromium. */
export function BrowserPanel() {
  const { t } = useTranslation();
  const { browser, installPercent, error, install, close } = useRuntime();
  const status = browser?.status;

  return (
    <div className="stack">
      <div className="browser-bar" data-live={status === BrowserStatus.Running}>
        <StatusLight
          tone={browserTone(status)}
          label={status ? t(browserStatusLabel(status)) : t('common.loading')}
        />
        {browser ? (
          <span className="mono faint">
            {t('browser.version', { version: browser.browserVersion })}
          </span>
        ) : null}
        {status === BrowserStatus.Installing ? (
          <>
            <div className="meter" aria-hidden="true">
              <div style={{ width: `${installPercent ?? 0}%` }} />
            </div>
            <span className="mono">{installPercent === null ? '…' : `${installPercent}%`}</span>
          </>
        ) : (
          <span style={{ flex: 1 }} />
        )}
        {status === BrowserStatus.NotInstalled ? (
          <button type="button" className="button button-primary" onClick={() => void install()}>
            {t('browser.install')}
          </button>
        ) : null}
        {status === BrowserStatus.Running ? (
          <button type="button" className="button" onClick={() => void close()}>
            {t('browser.close')}
          </button>
        ) : null}
      </div>
      {status === BrowserStatus.NotInstalled ? (
        <small className="faint">{t('browser.notInstalledHint')}</small>
      ) : null}
      {browser?.session ? (
        <small className="faint">
          {t('browser.session')} <span className="mono">{browser.session.startUrl}</span>
        </small>
      ) : null}
      <ErrorBanner error={error} />
    </div>
  );
}
