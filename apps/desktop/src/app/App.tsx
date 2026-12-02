import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RpcMethod } from '@vibetesting/contracts';
import { DashboardPage } from '../features/dashboard/DashboardPage.tsx';
import { AutomationProvider } from '../features/automation/AutomationContext.tsx';
import { NavigationBlockedBanner } from '../features/browser/NavigationBlockedBanner.tsx';
import { RuntimeProvider, useRuntime } from '../features/browser/BrowserContext.tsx';
import { ProjectsPage } from '../features/projects/ProjectsPage.tsx';
import { SettingsPage } from '../features/settings/SettingsPage.tsx';
import { WorkflowsPage } from '../features/workflows/WorkflowsPage.tsx';
import { engineRequest, isDesktopRuntime } from '../lib/engine-client.ts';
import { Section, navigationItems } from './navigation.ts';

function useSectionShortcuts(onNavigate: (section: Section) => void): void {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const item = navigationItems.find(
        ({ shortcut, phase }) => phase === null && shortcut === event.key,
      );
      if (item) {
        event.preventDefault();
        onNavigate(item.section);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onNavigate]);
}

/** Applies the locale stored by the engine once it is reachable. */
function useStoredLocale(engineRunning: boolean | undefined): void {
  const { i18n } = useTranslation();
  useEffect(() => {
    if (!engineRunning) return;
    void engineRequest(RpcMethod.SettingsGet)
      .then(({ locale }) => i18n.changeLanguage(locale))
      .catch(() => undefined);
  }, [engineRunning, i18n]);
}

function Shell() {
  const { t } = useTranslation();
  const { engineRunning, editRequest, clearEditRequest } = useRuntime();
  const [section, setSection] = useState<Section>(Section.Dashboard);
  const [creatingProject, setCreatingProject] = useState(false);
  const modifier = navigator.platform.toLowerCase().includes('mac') ? '⌘' : 'Ctrl';

  // A request to edit an environment opens it on the Projects screen, whatever was shown.
  const current = editRequest ? Section.Projects : section;
  const navigate = (next: Section) => {
    clearEditRequest();
    setCreatingProject(false);
    setSection(next);
  };
  useSectionShortcuts(navigate);
  useStoredLocale(engineRunning);

  return (
    <div className="shell">
      <aside className="rail">
        <div className="brand">
          <img src="/logo.svg" alt="" />
          <div>
            <strong>VibeTesting</strong>
            <small>{t('app.category')}</small>
          </div>
        </div>
        <nav className="nav" aria-label={t('nav.label')}>
          {navigationItems.map(({ section: item, phase, shortcut }) => (
            <button
              key={item}
              type="button"
              className="nav-item"
              disabled={phase !== null}
              aria-current={current === item ? 'page' : undefined}
              title={phase !== null ? t('nav.comingSoon', { phase }) : undefined}
              onClick={() => navigate(item)}
            >
              {t(`nav.${item}`)}
              {phase !== null ? (
                <span className="phase">{t('nav.phase', { phase })}</span>
              ) : shortcut ? (
                <kbd>{`${modifier}+${shortcut}`}</kbd>
              ) : null}
            </button>
          ))}
        </nav>
        <div className="rail-footer">
          <span className="status" data-tone={engineRunning ? 'ok' : 'bad'}>
            {engineRunning ? t('engine.online') : t('engine.offline')}
          </span>
          <span>vibetesting.com.br</span>
        </div>
      </aside>
      <main className="main">
        {!isDesktopRuntime() ? (
          <div className="banner" role="alert" style={{ margin: 24 }}>
            {t('engine.browserOnly')}
          </div>
        ) : engineRunning === false ? (
          <div className="banner" role="alert" style={{ margin: 24 }}>
            {t('engine.offlineBody')}
          </div>
        ) : null}
        <NavigationBlockedBanner />
        {current === Section.Dashboard ? (
          <DashboardPage
            onCreateProject={() => {
              setCreatingProject(true);
              setSection(Section.Projects);
            }}
            onOpenProjects={() => navigate(Section.Projects)}
          />
        ) : null}
        {current === Section.Projects ? (
          <ProjectsPage
            key={`${creatingProject}:${editRequest?.environmentId ?? ''}`}
            startCreating={creatingProject}
            focusProjectId={editRequest?.projectId}
          />
        ) : null}
        {current === Section.Recordings ? <WorkflowsPage /> : null}
        {current === Section.Settings ? <SettingsPage /> : null}
      </main>
    </div>
  );
}

export function App() {
  return (
    <RuntimeProvider>
      <AutomationProvider>
        <Shell />
      </AutomationProvider>
    </RuntimeProvider>
  );
}
