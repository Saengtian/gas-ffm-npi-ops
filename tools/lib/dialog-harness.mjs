/**
 * Builds a single-page harness that can mount any dialog component from the real
 * bundle, so the rendered fit check can open every dialog without clicking
 * through the app.
 *
 * The sources are compiled the same way tools/build.mjs compiles the shipped
 * bundle — same PARTS, same PRELUDE, same esbuild settings — but with an epilogue
 * that exposes the dialog components on `window.__FFM` instead of mounting
 * `<App/>`. Nothing here is shipped: the harness is a string in memory, served to
 * the headless browser over loopback.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PARTS, PRELUDE, scriptBody } from '../build.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const DIALOG_FILES = ['Part2_App.html', 'Part4_ViewsB.html', 'Part5_Modules.html'];

/**
 * Every component that renders an `aria-modal` dialog, with the file and line it
 * starts on. Components are bounded the way the source is written: a top-level
 * `function Name(` to the next one.
 */
export function dialogInventory() {
  const dialogs = [];
  for (const file of DIALOG_FILES) {
    const source = readFileSync(join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
    const functions = [...source.matchAll(/\nfunction (\w+)\(/g)].map((match) => ({
      name: match[1],
      at: match.index
    }));
    functions.forEach((entry, index) => {
      const end = index + 1 < functions.length ? functions[index + 1].at : source.length;
      if (!source.slice(entry.at, end).includes('aria-modal')) return;
      dialogs.push({
        file,
        name: entry.name,
        line: source.slice(0, entry.at).split('\n').length,
        params: parameterNames(source, entry.at)
      });
    });
  }
  return dialogs;
}

/**
 * The prop names a component destructures in its signature, so the rendered
 * check can hand it a plain object with those keys. React.createElement copies
 * own enumerable keys, so a Proxy of virtual props would arrive as `{}`.
 */
function parameterNames(source, at) {
  const signature = source.slice(at).match(/^\nfunction \w+\(\{([\s\S]*?)\}\)\s*\{/);
  if (!signature) return [];
  return signature[1]
    .split(',')
    .map((entry) => entry.split('=')[0].trim())
    .filter(Boolean);
}

const HARNESS_EPILOGUE = (names) => `
const __DIALOGS = { ${names.join(', ')} };
const __errors = [];
const __consoleError = console.error;
console.error = function (...args) {
  __errors.push(args.map((value) => String(value)).join(' ').slice(0, 600));
  __consoleError.apply(console, args);
};

window.__FFM = {
  names: Object.keys(__DIALOGS),
  errors: __errors,
  // The app's hook-free translator, so a test can resolve the same message keys
  // the UI renders instead of hard-coding one language's labels.
  tr,
  mount(name, props) {
    this.unmount();
    const host = document.createElement('div');
    host.id = '__dialog-host';
    document.body.appendChild(host);
    this._root = ReactDOM.createRoot(host);
    this._root.render(React.createElement(__DIALOGS[name], props));
  },
  unmount() {
    if (this._root) {
      try { this._root.unmount(); } catch (error) { /* already unmounted */ }
      this._root = null;
    }
    const host = document.getElementById('__dialog-host');
    if (host) host.remove();
  }
};
`;

/** Compiles the harness page: app styles, the app bundle, and the mount API. */
export async function buildHarness(names) {
  const esbuild = await import('esbuild');
  // Logo.html is included separately by Index.html, not compiled into the
  // bundle, so the harness defines APP_LOGO_URI the same way.
  const source = `${scriptBody('Logo')}${PRELUDE}${PARTS.map((part) => `\n// ===== ${part} =====\n${scriptBody(part)}`).join('\n')}${HARNESS_EPILOGUE(names)}`;
  const result = await esbuild.build({
    stdin: { contents: source, resolveDir: ROOT, sourcefile: 'dialog-harness.jsx', loader: 'jsx' },
    bundle: true,
    write: false,
    format: 'iife',
    target: ['es2019'],
    jsx: 'transform',
    minify: true,
    legalComments: 'none',
    nodePaths: [join(ROOT, 'node_modules')],
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent'
  });
  const script = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const styles = readFileSync(join(ROOT, 'Styles.html'), 'utf8');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Dialog fit harness</title>
${styles}
<style>
  html, body { height: 100%; margin: 0; padding: 0; }
  html { color-scheme: light; }
  html.dark { color-scheme: dark; }
  html.dark, html.dark body { background-color: #020617; }
</style>
</head>
<body>
<script>
  window.__FFM_GAS_CONFIG__ = { spreadsheetId: 'LOCAL_PREVIEW', sheetUrl: '', webAppUrl: '', userEmail: 'local-preview@minebea.co.th' };
</script>
<script>
  // Same theme bootstrap Index.html runs before paint: a saved choice wins,
  // otherwise the OS preference decides. This is what makes the emulated
  // prefers-color-scheme reach the rendered checks.
  (function () {
    var dark = false;
    try {
      var saved = localStorage.getItem('ffm-theme');
      dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch (error) {}
    if (dark) document.documentElement.classList.add('dark');
  })();
</script>
<script>
${script}
</script>
</body>
</html>`;
}
