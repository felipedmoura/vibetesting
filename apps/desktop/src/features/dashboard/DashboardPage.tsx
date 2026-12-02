import { useTranslation } from 'react-i18next';
import { BrowserStatus, RpcMethod, browserStatusLabel } from '@vibetesting/contracts';
import { PageHeader } from '../../components/PageHeader.tsx';
import { engineRequest } from '../../lib/engine-client.ts';
import { useAsync } from '../../lib/use-async.ts';
import { BrowserPanel } from '../browser/BrowserPanel.tsx';
import { useRuntime } from '../browser/BrowserContext.tsx';

interface DashboardPageProps {
  onCreateProject: () => void;
  onOpenProjects: () => void;
}

/** Real counts and states only; nothing here is sample data. */
export function DashboardPage({ onCreateProject, onOpenProjects }: DashboardPageProps) {
  const { t } = useTranslation();
  const { browser, engineRunning } = useRuntime();
  const projects = useAsync(() => engineRequest(RpcMethod.ProjectsList), [engineRunning]);

  const projectCount = projects.data?.length;
  const hasEnvironment = projects.data?.some((project) => project.environmentCount > 0) ?? false;
  const browserReady = browser !== undefined && browser.status !== BrowserStatus.NotInstalled;
  const browserLaunched = browser?.status === BrowserStatus.Running;

  return (
    <div className="page">
      <PageHeader
        eyebrow={t('app.tagline')}
        title={t('dashboard.title')}
        description={t('dashboard.subtitle')}
      />

      <div className="readouts">
        <div className="panel readout">
          <div className="readout-label">{t('dashboard.projects')}</div>
          <div className="readout-value">{projectCount ?? '—'}</div>
        </div>
        <div className="panel readout">
          <div className="readout-label">{t('dashboard.engine')}</div>
          <div className="readout-value" style={{ fontSize: 22 }}>
            {engineRunning === undefined
              ? '—'
              : engineRunning
                ? t('dashboard.engineOnline')
                : t('dashboard.engineOffline')}
          </div>
        </div>
        <div className="panel readout">
          <div className="readout-label">{t('dashboard.browser')}</div>
          <div className="readout-value" style={{ fontSize: 22 }}>
            {browser ? t(browserStatusLabel(browser.status)) : '—'}
          </div>
        </div>
      </div>

      <section className="panel" style={{ marginBottom: 24 }}>
        <div className="panel-head">
          <h2>{t('dashboard.getStarted')}</h2>
        </div>
        <ol className="steps">
          <li data-done={hasEnvironment}>
            <div>
              <strong>{t('dashboard.stepProject')}</strong>
              <span className="muted">{t('dashboard.stepProjectBody')}</span>
            </div>
            <button
              type="button"
              className="button button-small"
              onClick={hasEnvironment ? onOpenProjects : onCreateProject}
            >
              {hasEnvironment ? t('dashboard.openProjects') : t('projects.new')}
            </button>
          </li>
          <li data-done={browserReady}>
            <div>
              <strong>{t('dashboard.stepBrowser')}</strong>
              <span className="muted">{t('dashboard.stepBrowserBody')}</span>
            </div>
          </li>
          <li data-done={browserLaunched}>
            <div>
              <strong>{t('dashboard.stepLaunch')}</strong>
              <span className="muted">{t('dashboard.stepLaunchBody')}</span>
            </div>
          </li>
        </ol>
      </section>

      <BrowserPanel />
    </div>
  );
}
