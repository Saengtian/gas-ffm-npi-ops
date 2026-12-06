/**
 * Compiles Styles.html from tools/tailwind.css and tailwind.config.js.
 *
 * Apps Script includes Styles.html directly, so the checked-in file must be the
 * full stylesheet, not a link to a build output. Tailwind scans the Part files
 * for classes, so adding a utility to a view and running `npm run build:css` is
 * the only declaration it needs.
 *
 * Run: npm run build:css   (also part of `npm run build`)
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'node_modules', 'tailwindcss', 'lib', 'cli.js');
const INPUT = join(ROOT, 'tools', 'tailwind.css');
const CONFIG = join(ROOT, 'tailwind.config.js');
const OUTPUT = join(ROOT, 'Styles.html');

/** Compiles the stylesheet without touching Styles.html. */
export function buildStyles() {
  if (!existsSync(CLI)) {
    throw new Error('Tailwind is missing. Run `npm install`, then rerun `npm run build:css`.');
  }

  const temp = mkdtempSync(join(tmpdir(), 'ffm-css-'));
  const compiled = join(temp, 'styles.css');
  try {
    const result = spawnSync(
      process.execPath,
      [CLI, '--config', CONFIG, '--input', INPUT, '--output', compiled, '--minify'],
      { cwd: ROOT, encoding: 'utf8' }
    );
    if (result.status !== 0) {
      process.stderr.write(result.stdout || '');
      process.stderr.write(result.stderr || '');
      throw new Error(`Tailwind exited with ${result.status === null ? result.signal : result.status}`);
    }

    // The minifier prepends `/*! tailwindcss ... https://tailwindcss.com*/`.
    // GAS HtmlService truncates an included file at a literal URL, so the
    // stylesheet keeps no comments and the build refuses any URL left in it.
    const css = readFileSync(compiled, 'utf8').replace(/\/\*![\s\S]*?\*\//g, '').trim();
    if (/https?:\/\//i.test(css)) {
      throw new Error('Compiled CSS contains an http(s) URL; Apps Script would truncate Styles.html there.');
    }
    const html =
      '<!-- Built by tools/build-css.mjs from tools/tailwind.css + tailwind.config.js. Do not edit. -->\n' +
      `<style>\n${css}\n</style>\n`;
    return { html, css };
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { html } = buildStyles();
  writeFileSync(OUTPUT, html);
  console.log(`Styles.html  ${(html.length / 1024).toFixed(0)} KB compiled stylesheet`);
}
