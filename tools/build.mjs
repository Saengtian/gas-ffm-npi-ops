/**
 * Builds the file Apps Script actually serves for the client:
 *
 *   Bundle.html — React 18 + every view, precompiled from the Part*.html sources
 *                 (no Babel, no cdnjs). Styles.html is compiled separately by
 *                 tools/build-css.mjs; SheetJs.html is vendored upstream code.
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
import { createRequire } from "node:module";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
export const PARTS = ["Icons", "Part1_Data", "Part2_App", "Part3_ViewsA", "Part4_ViewsB", "Part5_Modules", "Part6_Reports"];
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

/**
 * The fan assembly 3D viewer is a standalone HTML document. It is embedded in
 * the bundle and mounted in an iframe on the Home page. Every "/" is stored as
 * "~" (which the viewer never uses) while embedded, so the long minified bundle
 * line carries no "//" for Apps Script's HTML pipeline to cut at; the real
 * slashes return at runtime.
 */
export const FAN_VIEWER_FILE = "fdb_fan_motor_assembly_3d_exploded_dwg_viewer.html";

/** Reader for the embedded viewer: drops HTML comments, leading indentation and
 * blank lines, then minifies the inline style and script with esbuild to keep
 * the bundle small. Only the bytes change; the rendered page is the same. */
function minifyViewerParts(html) {
  let esbuild = null;
  try {
    esbuild = createRequire(import.meta.url)("esbuild");
  } catch (e) {
    return html;
  }
  return html
    .replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/g, (all, open, body, close) => {
      if (!body.trim() || /\bsrc=/.test(open)) return all;
      try {
        return open + esbuild.transformSync(body, { minify: true, target: ["es2019"], legalComments: "none" }).code + close;
      } catch (e) {
        return all;
      }
    })
    .replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/g, (all, open, body, close) => {
      try {
        return open + esbuild.transformSync(body, { loader: "css", minify: true }).code + close;
      } catch (e) {
        return all;
      }
    });
}

function fanViewerHtml() {
  const stripped = readSource(FAN_VIEWER_FILE)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^[ \t]+/gm, "")
    .replace(/^\n/gm, "");
  return minifyViewerParts(stripped);
}

/** React/ReactDOM come from node_modules, so nothing is fetched at runtime. */
export const PRELUDE = `import React from 'react';
import ReactDOM from 'react-dom';
const { useState, useMemo, useEffect, useRef, useCallback } = React;
const FAN_VIEWER_HTML = ${JSON.stringify(fanViewerHtml().replaceAll("/", "~"))}.split("~").join("/");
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

// Logo.html is served on its own and inlined by Index.html (and the local
// preview), keeping its ~32 KB out of Bundle.html. It stays in the digest so a
// logo change still forces a rebuild of the bundle stamp.
export const SERVED_FILES = ["Code.js", "Index.html", "Logo.html", ...PARTS.map((name) => `${name}.html`)];
const DIGEST_FILES = [...SERVED_FILES, FAN_VIEWER_FILE];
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

/**
 * The digest of a set of served sources, as `read(name)` returns them.
 *
 * The pre-commit guard hashes the staged blobs with this same function, so
 * the digest it compares and the digest the build stamps cannot drift apart.
 * Line endings are normalised here because core.autocrlf checks sources out
 * as CRLF while the index stores LF.
 */
export function digestForSources(read) {
  const hash = createHash("sha256");
  for (const name of DIGEST_FILES) {
    hash.update(name);
    hash.update("\0");
    hash.update(String(read(name)).replace(/\r\n/g, "\n"), "utf8");
  }
  return hash.digest("hex").slice(0, 7);
}

function releaseDigest() {
  return digestForSources(readSource);
}
function stampSource(code, digest) {
  if (!STAMP_LINE.test(code)) {
    throw new Error(
      "Part1_Data.html has no `const APP_BUILD = { version: 0, digest: 'unbuilt', files: 0 };` line to stamp"
    );
  }
  return code.replace(
    STAMP_LINE,
    `const APP_BUILD = { version: 0, digest: '${digest}', files: ${SERVED_FILES.length} };`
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

export function scriptBody(name) {
  const html = readSource(`${name}.html`);
  const match = html.match(/<script[^>]*>([\s\S]*)<\/script>/);
  if (!match) throw new Error(`${name}.html has no <script> block to compile`);
  return match[1];
}

/**
 * Builds the bundle and returns `{ html, digest }` without touching the disk.
 *
 * Writing is the CLI's job below, so callers such as the drift test can compare
 * the generated text against the committed file and cannot accidentally rewrite
 * it. The digest is computed once and used for both the stamp and the returned
 * value, so the printed build id always matches the one baked into the bundle.
 */
export async function build() {
  const esbuild = await loadEsbuild();
  const digest = releaseDigest();
  const code = stampSource(
    PRELUDE + PARTS.map((name) => `\n// ===== ${name} =====\n${scriptBody(name)}`).join("\n") + EPILOGUE,
    digest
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
  return { html, digest };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { html, digest } = await build();
  writeFileSync(BUNDLE, html);
  console.log(`Bundle.html  ${(html.length / 1024).toFixed(0)} KB compiled bundle (build ${digest})`);
}
