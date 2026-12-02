import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);

function playwrightCoreDirectory(): string {
  return dirname(require.resolve('playwright-core/package.json'));
}

interface BrowsersManifest {
  browsers: { name: string; browserVersion?: string }[];
}

/** Chromium version pinned by the bundled Playwright release. */
export function readChromiumVersion(): string {
  const manifest = JSON.parse(
    readFileSync(join(playwrightCoreDirectory(), 'browsers.json'), 'utf8'),
  ) as BrowsersManifest;
  return manifest.browsers.find(({ name }) => name === 'chromium')?.browserVersion ?? 'unknown';
}

const progressPattern = /(\d{1,3})% of/g;

/** Last download percentage found in a chunk of installer output, if any. */
export function parseInstallProgress(chunk: string): number | null {
  const matches = [...chunk.matchAll(progressPattern)];
  const last = matches.at(-1)?.[1];
  return last === undefined ? null : Math.min(100, Number(last));
}

/**
 * Downloads Chromium into `browsersPath` using Playwright's own installer
 * (spawned with the current Node runtime). Resolves when the install finished.
 */
export function installChromium(
  browsersPath: string,
  onProgress: (percent: number | null) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [join(playwrightCoreDirectory(), 'cli.js'), 'install', 'chromium', '--no-shell'],
      {
        env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: browsersPath },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      },
    );
    let lastPercent: number | null = null;
    let errorOutput = '';

    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      const percent = parseInstallProgress(chunk);
      if (percent !== null && percent !== lastPercent) {
        lastPercent = percent;
        onProgress(percent);
      }
    });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      errorOutput = (errorOutput + chunk).slice(-4000);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Chromium installer exited with code ${code}: ${errorOutput.trim()}`));
      }
    });
  });
}
