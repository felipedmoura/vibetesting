// Turns the captured PNGs into web-friendly files.
//
//   node scripts/screenshots/encode.mjs --landing ../vibetesting-landing-page --repo .
//
// Landing: public/shots/<locale>/<name>.webp and demo.webp (animated), for every language.
// Repo: docs/assets/screenshots/<name>.webp and docs/assets/demo.gif, English only.
// Needs `sharp`, which the landing page already depends on.
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: { landing: { type: 'string' }, repo: { type: 'string' } },
});
const landing = values.landing ? resolve(values.landing) : undefined;
const repo = values.repo ? resolve(values.repo) : undefined;
const here = new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const out = join(here, '.out');

const sharp = createRequire(join(landing ?? repo ?? here, 'package.json'))('sharp');
const shots = ['dashboard', 'projects', 'workflow', 'dataset', 'runs', 'failed-run', 'settings'];
const locales = readdirSync(out).filter((name) => ['en', 'pt', 'es', 'fr'].includes(name));

async function animation(locale, width) {
  const frames = JSON.parse(readFileSync(join(out, locale, 'frames', 'frames.json'), 'utf8'));
  const buffers = await Promise.all(
    frames.map((f) =>
      sharp(join(out, locale, 'frames', f.file))
        .resize({ width })
        .png()
        .toBuffer(),
    ),
  );
  const info = await sharp(buffers[0]).metadata();
  const joined = sharp(buffers, { join: { across: 1, animated: true } });
  return { joined, delay: frames.map((f) => f.delay), height: info.height, width: info.width };
}

for (const locale of locales) {
  if (landing) {
    const dir = join(landing, 'public', 'shots', locale);
    mkdirSync(dir, { recursive: true });
    for (const name of shots) {
      await sharp(join(out, locale, `${name}.png`))
        .resize({ width: 1800 })
        .webp({ quality: 82 })
        .toFile(join(dir, `${name}.webp`));
    }
    const { joined, delay } = await animation(locale, 1100);
    await joined.webp({ quality: 78, delay, loop: 0 }).toFile(join(dir, 'demo.webp'));
    console.log(`landing ${locale} ok`);
  }
  if (repo && locale === 'en') {
    const dir = join(repo, 'docs', 'assets', 'screenshots');
    mkdirSync(dir, { recursive: true });
    for (const name of shots) {
      await sharp(join(out, locale, `${name}.png`))
        .resize({ width: 1600 })
        .webp({ quality: 82 })
        .toFile(join(dir, `${name}.webp`));
    }
    const { joined, delay } = await animation(locale, 960);
    await joined
      .gif({ delay, loop: 0, effort: 7 })
      .toFile(join(repo, 'docs', 'assets', 'demo.gif'));
    console.log('repo en ok');
  }
}
