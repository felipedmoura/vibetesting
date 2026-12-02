// Prepares the engine for a packaged desktop build:
//  1. bundles src/main.ts into src-tauri/resources/engine/main.mjs (esbuild);
//  2. copies playwright-core next to it (it loads its own files at runtime);
//  3. copies the current Node runtime as the Tauri sidecar binaries/node-<triple>.
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const engineDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const tauriDir = join(engineDir, '..', '..', 'apps', 'desktop', 'src-tauri');
const outputDir = join(tauriDir, 'resources', 'engine');

rmSync(outputDir, { recursive: true, force: true });
mkdirSync(outputDir, { recursive: true });

await build({
  entryPoints: [join(engineDir, 'src', 'main.ts')],
  outfile: join(outputDir, 'main.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['playwright-core'],
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  legalComments: 'linked',
});

cpSync(
  dirname(require.resolve('playwright-core/package.json')),
  join(outputDir, 'node_modules', 'playwright-core'),
  { recursive: true, dereference: true },
);

const hostTriple = /host: (\S+)/.exec(execFileSync('rustc', ['-vV'], { encoding: 'utf8' }))?.[1];
if (!hostTriple) {
  throw new Error('Could not determine the Rust host target triple');
}
const extension = process.platform === 'win32' ? '.exe' : '';
const sidecar = join(tauriDir, 'binaries', `node-${hostTriple}${extension}`);
mkdirSync(dirname(sidecar), { recursive: true });
cpSync(process.execPath, sidecar);
chmodSync(sidecar, 0o755);

console.log(`Engine bundled to ${outputDir}\nNode sidecar: ${sidecar}`);
