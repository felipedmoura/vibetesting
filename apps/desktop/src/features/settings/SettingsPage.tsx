import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RpcMethod, locales, type Locale } from '@vibetesting/contracts';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { Field } from '../../components/Field.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import {
  engineRequest,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';
import { useAsync } from '../../lib/use-async.ts';
import { BrowserPanel } from '../browser/BrowserPanel.tsx';
import { AiSettingsPanel } from './AiSettingsPanel.tsx';

export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const ping = useAsync(() => engineRequest(RpcMethod.SystemPing), []);
  const [error, setError] = useState<EngineRequestError>();

  async function changeLocale(locale: Locale) {
    setError(undefined);
    try {
      const settings = await engineRequest(RpcMethod.SettingsUpdate, { locale });
      await i18n.changeLanguage(settings.locale);
    } catch (caught) {
      setError(toEngineRequestError(caught));
    }
  }

  return (
    <div className="page">
      <PageHeader eyebrow={t('nav.settings')} title={t('settings.title')} />
      <div className="stack">
        <section className="panel">
          <div className="panel-head">
            <h2>{t('settings.general')}</h2>
          </div>
          <div className="panel-body stack">
            <Field label={t('settings.language')} hint={t('settings.languageHint')}>
              {({ id, describedBy }) => (
                <select
                  id={id}
                  className="select"
                  style={{ maxWidth: 280 }}
                  value={i18n.language}
                  aria-describedby={describedBy}
                  onChange={(event) => void changeLocale(event.target.value as Locale)}
                >
                  {locales.map((locale) => (
                    <option key={locale} value={locale}>
                      {t(`languages.${locale}`)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <ErrorBanner error={error} />
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>{t('settings.browser')}</h2>
          </div>
          <div className="panel-body stack">
            <p className="muted" style={{ margin: 0 }}>
              {t('settings.browserBody')}
            </p>
            <BrowserPanel />
          </div>
        </section>

        <AiSettingsPanel />

        <section className="panel">
          <div className="panel-head">
            <h2>{t('settings.about')}</h2>
          </div>
          <div className="panel-body stack">
            <p className="muted" style={{ margin: 0 }}>
              {t('settings.privacy')}
            </p>
            <dl className="grid-2" style={{ margin: 0 }}>
              <div>
                <dt className="faint">{t('settings.engineVersion')}</dt>
                <dd className="mono" style={{ margin: 0 }}>
                  {ping.data ? `${ping.data.engineVersion} · Node ${ping.data.nodeVersion}` : '—'}
                </dd>
              </div>
              <div>
                <dt className="faint">{t('settings.license')}</dt>
                <dd className="mono" style={{ margin: 0 }}>
                  Apache-2.0 · vibetesting.com.br
                </dd>
              </div>
            </dl>
          </div>
        </section>
      </div>
    </div>
  );
}
