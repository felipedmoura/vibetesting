/** Top-level sections. `phase` marks sections not built yet (shown disabled). */
export const Section = {
  Dashboard: 'dashboard',
  Projects: 'projects',
  Automations: 'automations',
  Recordings: 'recordings',
  Runs: 'runs',
  Network: 'network',
  Reports: 'reports',
  Settings: 'settings',
} as const;

export type Section = (typeof Section)[keyof typeof Section];

export interface NavigationItem {
  section: Section;
  /** Development phase that delivers the section; null when available. */
  phase: number | null;
  /** Key used with Ctrl/Cmd to jump to the section. */
  shortcut: string | null;
}

export const navigationItems: readonly NavigationItem[] = [
  { section: Section.Dashboard, phase: null, shortcut: '1' },
  { section: Section.Projects, phase: null, shortcut: '2' },
  { section: Section.Automations, phase: 3, shortcut: null },
  { section: Section.Recordings, phase: null, shortcut: '3' },
  { section: Section.Runs, phase: 4, shortcut: null },
  { section: Section.Network, phase: 4, shortcut: null },
  { section: Section.Reports, phase: 4, shortcut: null },
  { section: Section.Settings, phase: null, shortcut: ',' },
];
