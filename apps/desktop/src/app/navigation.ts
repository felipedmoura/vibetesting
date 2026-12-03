/** Top-level sections. */
export const Section = {
  Dashboard: 'dashboard',
  Projects: 'projects',
  Recordings: 'recordings',
  Settings: 'settings',
} as const;

export type Section = (typeof Section)[keyof typeof Section];

export interface NavigationItem {
  section: Section;
  /** Key used with Ctrl/Cmd to jump to the section. */
  shortcut: string;
  /** SVG path data (20x20 grid) of the section's icon. */
  icon: string;
}

export const navigationItems: readonly NavigationItem[] = [
  { section: Section.Dashboard, shortcut: '1', icon: 'M3 9.5 10 3l7 6.5V17h-4.5v-5h-5v5H3z' },
  {
    section: Section.Projects,
    shortcut: '2',
    icon: 'M2.5 5.5h5l1.5 2h8.5v8.5h-15zM2.5 5.5v-1h5',
  },
  {
    section: Section.Recordings,
    shortcut: '3',
    icon: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm0 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  },
  {
    section: Section.Settings,
    shortcut: ',',
    icon: 'M4 6h12M4 10h12M4 14h12M7 4v4M13 8v4M9 12v4',
  },
];
