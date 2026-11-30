/**
 * Builds the file Apps Script actually serves for the client:
 *
 *   Bundle.html — React 18 + every view, precompiled from the Part*.html sources
 *                 (no Babel, no cdnjs). Styles.html / SheetJs.html are built by
 *                 the upstream project's tooling and are left untouched here.
 *
 * Sources stay human-readable in Icons.html / Part*.html; only this script reads
 * them. Run:  node tools/build.mjs   (after `npm install` / `bun install`)
 *
 * Dependencies are resolved from this project's own node_modules only. They are
 * pinned in package.json so a fresh clone reproduces the same bundle.
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const PARTS = ["Icons", "Part1_Data", "Part2_App", "Part3_ViewsA", "Part4_ViewsB", "Part5_Modules", "Part6_Reports"];
const BUNDLE = join(ROOT, "Bundle.html");

const LOCAL_DEPS = join(ROOT, "node_modules");
const DEPS_HELP =
  "Build dependencies are missing. Run `npm install` (or `bun install`) in the project root, then re-run `node tools/build.mjs`.";

/** The build has no fallback: everything comes from this project's node_modules. */
function requireLocalDeps() {
  const missing = ["esbuild", "react", "react-dom"].filter(
    (pkg) => !existsSync(join(LOCAL_DEPS, pkg, "package.json"))
  );
  if (missing.length > 0) {
    throw new Error(`${DEPS_HELP}\nMissing: ${missing.join(", ")}`);
  }
}

async function loadEsbuild() {
  requireLocalDeps();
  try {
    return await import("esbuild");
  } catch (e) {
    throw new Error(`${DEPS_HELP}\nCould not load esbuild: ${e.message}`);
  }
}

/** React/ReactDOM come from node_modules, so nothing is fetched at runtime. */
const PRELUDE = `import React from 'react';
import ReactDOM from 'react-dom';
const { useState, useMemo, useEffect, useRef, useCallback } = React;
`;

/** Mounting used to be a second <script type="text/babel"> at the end of Index. */
const EPILOGUE = `
const rootEl = document.getElementById('root');
if (ReactDOM.createRoot) {
  ReactDOM.createRoot(rootEl).render(<App />);
} else {
  ReactDOM.render(<App />, rootEl);
}
`;

const SERVED_FILES = ["Code.js", "Index.html", ...PARTS.map((name) => `${name}.html`)];
const STAMP_LINE = /const APP_BUILD = \{ version: 0, digest: 'unbuilt', files: 0 \};/;

/**
 * Reads a served source with line endings normalised to LF.
 *
 * core.autocrlf checks these files out as CRLF on Windows while the committed
 * blobs are LF, and the bundle contains both their text and a digest of their
 * bytes. Without this, the same sources would produce a different bundle
 * depending on each clone's git settings, so a fresh checkout could never
 * reproduce the committed Bundle.html.
 */
function readSource(name) {
  return readFileSync(join(ROOT, name), "utf8").replace(/\r\n/g, "\n");
}

function releaseDigest() {
  const hash = createHash("sha256");
  for (const name of SERVED_FILES) {
    hash.update(name);
    hash.update("\0");
    hash.update(readSource(name), "utf8");
  }
  return hash.digest("hex").slice(0, 7);
}

function stampSource(code) {
  if (!STAMP_LINE.test(code)) {
    throw new Error(
      "Part1_Data.html has no `const APP_BUILD = { version: 0, digest: 'unbuilt', files: 0 };` line to stamp"
    );
  }
  return code.replace(
    STAMP_LINE,
    `const APP_BUILD = { version: 0, digest: '${releaseDigest()}', files: ${SERVED_FILES.length} };`
  );
}

/**
 * Apps Script's HTML pipeline strips from a raw `http://` to the end of that
 * line, reads `<?` as a template scriptlet, and would close on a literal
 * </script> — so all three are escaped. The escapes are no-ops to the JS itself.
 */
function escapeForHtml(js) {
  return js
    .replace(/<\/script/gi, "<\\/script")
    .replaceAll("http://", "http:\\/\\/")
    .replaceAll("<?", "<\\?");
}

function scriptBody(name) {
  const html = readSource(`${name}.html`);
  const match = html.match(/<script[^>]*>([\s\S]*)<\/script>/);
  if (!match) throw new Error(`${name}.html has no <script> block to compile`);
  return match[1];
}

/**
 * Builds the bundle and returns its full HTML text.
 *
 * `write: false` generates the bundle without touching Bundle.html, so the
 * drift test can compare against the committed file without rewriting it.
 */
export async function build({ quiet = false, write = true } = {}) {
  const esbuild = await loadEsbuild();
  const code = stampSource(
    PRELUDE + PARTS.map((name) => `\n// ===== ${name} =====\n${scriptBody(name)}`).join("\n") + EPILOGUE
  );

  const result = await esbuild.build({
    stdin: { contents: code, resolveDir: ROOT, sourcefile: "app.jsx", loader: "jsx" },
    bundle: true,
    write: false,
    format: "iife",
    target: ["es2019"],
    jsx: "transform",
    minify: true,
    legalComments: "none",
    nodePaths: [LOCAL_DEPS],
    define: { "process.env.NODE_ENV": '"production"' },
    logLevel: "silent"
  });

  const js = escapeForHtml(result.outputFiles[0].text);
  const html = `<!-- Built by tools/build.mjs from Icons.html + Part*.html. Do not edit. -->\n<script>\n${js}\n</script>\n`;
  if (write) writeFileSync(BUNDLE, html);
  if (!quiet) {
    console.log(`Bundle.html  ${(js.length / 1024).toFixed(0)} KB compiled JS (build ${releaseDigest()})`);
  }
  return html;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await build();
}
