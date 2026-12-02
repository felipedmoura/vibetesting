import { z } from 'zod';
import type { BrowserStatus } from '../enums/browser-status.ts';
import { idSchema } from './common.ts';

export const launchBrowserDataSchema = z.strictObject({ environmentId: idSchema });

export type LaunchBrowserData = z.infer<typeof launchBrowserDataSchema>;

export interface BrowserSessionResource {
  projectId: string;
  environmentId: string;
  startUrl: string;
  startedAt: string;
}

export interface BrowserStateResource {
  status: BrowserStatus;
  /** Chromium revision bundled with the engine's Playwright version. */
  browserVersion: string;
  session: BrowserSessionResource | null;
}

export interface BrowserInstallProgressResource {
  /** 0-100, or null while the size is unknown. */
  percent: number | null;
}
