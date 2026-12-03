import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const appRoot = resolve(__dirname, '..');

/**
 * The desktop window runs with Tauri's `freezePrototype`, so `Object.prototype` is frozen
 * before any of our code loads. A library that assigns an inherited property such as
 * `constructor` then throws at import time and the window stays blank, which the jsdom
 * tests cannot see. Each import runs in a fresh Node process with the prototype frozen.
 */
function importWithFrozenPrototype(specifier: string): string {
  const script = [
    'Object.freeze(Object.prototype);',
    `await import(${JSON.stringify(specifier)});`,
    'process.stdout.write("loaded");',
  ].join('\n');
  return execFileSync(process.execPath, ['--input-type=module', '--eval', script], {
    cwd: appRoot,
    encoding: 'utf8',
  });
}

describe('dependencies under a frozen Object.prototype', () => {
  // React Flow pulls in d3-color, patched in patches/ for exactly this reason.
  it('loads React Flow', () => {
    expect(importWithFrozenPrototype('@xyflow/react')).toBe('loaded');
  });
});
