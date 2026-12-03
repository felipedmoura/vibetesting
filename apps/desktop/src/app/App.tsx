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
      const item = navigationItems.find(({ shortcut }) => shortcut === event.key);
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
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('rail') === 'collapsed');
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
    <div className="shell" data-collapsed={collapsed || undefined}>
      <aside className="rail">
        <div className="brand">
          <img src="/logo.svg" alt="" />
          <div>
            <strong>VibeTesting</strong>
            <small>{t('app.category')}</small>
          </div>
        </div>
        <nav className="nav" aria-label={t('nav.label')}>
          {navigationItems.map(({ section: item, shortcut, icon }) => (
            <button
              key={item}
              type="button"
              className="nav-item"
              aria-current={current === item ? 'page' : undefined}
              aria-label={collapsed ? t(`nav.${item}`) : undefined}
              title={collapsed ? `${t(`nav.${item}`)} (${modifier}+${shortcut})` : undefined}
              onClick={() => navigate(item)}
            >
              <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                <path
                  d={icon}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </svg>
              <span className="nav-label">{t(`nav.${item}`)}</span>
              <kbd>{`${modifier}+${shortcut}`}</kbd>
            </button>
          ))}
        </nav>
        <button
          type="button"
          className="button button-ghost button-small rail-toggle"
          aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
          title={collapsed ? t('nav.expand') : t('nav.collapse')}
          onClick={() => {
            localStorage.setItem('rail', collapsed ? 'expanded' : 'collapsed');
            setCollapsed(!collapsed);
          }}
        >
          {collapsed ? '»' : '«'}
        </button>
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
            onNavigate={navigate}
          />
        ) : null}
        {current === Section.Recordings ? <WorkflowsPage onNavigate={navigate} /> : null}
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
