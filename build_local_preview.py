"""Build a standalone LocalPreview.html from Styles.html + Bundle.html.

Index.html uses Google Apps Script server-side includes (<?!= include(...) ?>)
that a plain browser cannot render. This script inlines the already-compiled
Tailwind CSS (Styles.html) and the compiled React bundle (Bundle.html) into a
single file that runs from any static file server.

The app detects the absence of window.google.script.run and runs in
"local preview" mode against the INITIAL_* fixtures in Part1_Data.html.

The Holidays list is not a fixture: this script reads the live "holidays" slice
from _FFM_STATE_STORE in the FMEC sheet (through tools/read-state-slice.mjs) and
injects it as window.__FFM_PREVIEW_HOLIDAYS__, so the preview counts working
days like the live app.
"""
import hashlib
import json
import os
import re
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
SELF = "build_local_preview.py"


def read(name):
    with open(os.path.join(HERE, name), "r", encoding="utf-8") as fh:
        return fh.read()


def digest(name):
    """sha256 of a source, with line endings normalised to LF.

    CRLF checkouts must hash identically to the machine that generated the
    preview, otherwise tools/test-local-preview-drift.mjs would report stale
    output for a preview that is actually current.
    """
    return hashlib.sha256(read(name).replace("\r\n", "\n").encode("utf-8")).hexdigest()


def sheet_holidays():
    """Read the live Holidays list from _FFM_STATE_STORE, so the preview matches the app.

    tools/read-state-slice.mjs reassembles the "holidays" slice with the same
    clasp sign-in as `npm run test:sheet-copy`. The build stops when the list
    cannot be read, so the preview never silently keeps an old list.
    """
    script = os.path.join(HERE, "tools", "read-state-slice.mjs")
    try:
        done = subprocess.run(
            ["node", script, "holidays"],
            cwd=HERE,
            capture_output=True,
            text=True,
            encoding="utf-8",
        )
    except OSError as exc:
        raise SystemExit("Cannot read the Holidays slice from the sheet: node is not available (%s)" % exc)
    if done.returncode != 0:
        raise SystemExit(
            "Cannot read the Holidays slice from the sheet:\n" + (done.stderr or done.stdout).strip()
        )
    try:
        holidays = json.loads(done.stdout)
    except ValueError as exc:
        raise SystemExit("The Holidays slice from the sheet is not valid JSON (%s)" % exc)
    if not isinstance(holidays, list):
        raise SystemExit("The Holidays slice from the sheet is not a list.")
    return holidays


def preview_holidays():
    """The Holidays list to embed, or a clear stop when the sheet cannot be read.

    FFM_PREVIEW_HOLIDAYS_JSON is an explicit escape hatch for a machine whose
    Google sign-in cannot use the Sheets API. It is never a silent fallback:
    the build prints a warning when it is used.
    """
    override = os.environ.get("FFM_PREVIEW_HOLIDAYS_JSON", "").strip()
    if override:
        print("WARNING: holidays come from FFM_PREVIEW_HOLIDAYS_JSON, not from the live sheet.")
        holidays = json.loads(override)
        if not isinstance(holidays, list):
            raise SystemExit("FFM_PREVIEW_HOLIDAYS_JSON must be a JSON list.")
        return holidays
    return sheet_holidays()


# Embedded in the preview as window.__FFM_PREVIEW_HOLIDAYS__; Part1_Data reads it
# as INITIAL_HOLIDAYS. "<" is escaped so the text cannot close the <script> tag.
holidays = preview_holidays()
holidays_json = json.dumps(holidays, ensure_ascii=False).replace("<", "\\u003c")


# SheetJS is ~486 KB minified; embed it once in the local preview so the
# client-side loadSheetJsLib() can find window.XLSX without needing the GAS bridge.
sheetjs_html = read("SheetJs.html")
m = re.search(r"<script[^>]*>([\s\S]*)</script>", sheetjs_html, flags=re.IGNORECASE | re.DOTALL)
sheetjs_source = m.group(1) if m else ""


styles = read("Styles.html")
bundle = read("Bundle.html")

# Logo.html is inlined by Index.html on its own; do the same here so the preview
# defines APP_LOGO_URI before the bundle runs.
logo_html = read("Logo.html")
logo_match = re.search(r"<script[^>]*>([\s\S]*)</script>", logo_html, flags=re.IGNORECASE | re.DOTALL)
logo_source = logo_match.group(1) if logo_match else ""

# Reuse the favicon link from Index.html so the preview tab shows the same icon.
favicon_match = re.search(r'<link rel="icon"[^>]*>', read("Index.html"))
favicon_link = favicon_match.group(0) if favicon_match else ""

# The preview records what it was built from, so the drift test can prove it is
# current without reimplementing this template. The builder hashes itself too, so
# editing this script without regenerating the preview is caught.
stamp = (
    "<!-- local-preview sources:"
    f" styles={digest('Styles.html')}"
    f" sheetjs={digest('SheetJs.html')}"
    f" logo={digest('Logo.html')}"
    f" bundle={digest('Bundle.html')}"
    f" template={digest(SELF)}"
    " -->"
)

# Styles.html is a <style> block; Bundle.html is a <script> block.
html = f"""{stamp}
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>FFM NPI Ops — LOCAL PREVIEW (not cloud)</title>
  {favicon_link}
  <script>
    (function () {{
      var dark = false;
      try {{
        var saved = localStorage.getItem('ffm-theme');
        dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
      }} catch (e) {{}}
      if (dark) document.documentElement.classList.add('dark');
    }})();
    // Local preview: no GAS backend. The app's own isGasEnv check falls back to
    // LOCAL_PREVIEW config and the INITIAL_* fixtures.
    window.__FFM_GAS_CONFIG__ = {{
      spreadsheetId: 'LOCAL_PREVIEW',
      sheetUrl: '',
      webAppUrl: '',
      userEmail: 'local-preview@minebea.co.th'
    }};
    // Preview-only demo history: a few runs per variant plus Cpk and gate history,
    // so the KPI trend, the Pareto panels and a scoped deep dive have movement.
    // Part2 reads this flag; Apps Script never sets it.
    window.__FFM_DEMO__ = {{ runsPerVariant: 4, readingsPerSpec: 3, seed: 11 }};

  </script>
  <script>
    {sheetjs_source}
  </script>
  <script>
    {logo_source}
  </script>
  {styles}
  <style>
    html, body, #root {{
      height: 100%;
      margin: 0;
      padding: 0;
      background-color: #f8fafc;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    }}
    html {{ color-scheme: light; }}
    html.dark {{ color-scheme: dark; }}
    html.dark, html.dark body, html.dark #root {{ background-color: #020617; }}
    .ffm-splash {{
      display: flex;
      flex-direction: column;
      align-items: center; justify-content: center;
      min-height: 100vh; padding: 24px; background-color: #0f172a; color: #f8fafc; gap: 14px;
    }}
    .ffm-spinner {{
      width: 36px; height: 36px;
      border: 3px solid rgba(148,163,184,.25);
      border-top-color: #38bdf8; border-radius: 9999px; animation: ffm-spin .8s linear infinite;
    }}
    @keyframes ffm-spin {{ to {{ transform: rotate(360deg); }} }}
    @media (prefers-reduced-motion: reduce) {{
      .ffm-spinner {{ animation: none; }}
      .animate-spin {{ animation: none; }}
      .animate-pulse {{ animation: none; }}
    }}
    ::selection {{ background: #bfdbfe; color: #0f172a; }}
    html.dark ::selection {{ background: #1e3a8a; color: #f8fafc; }}
  </style>
</head>
<body>
  <div id="root">
    <div class="ffm-splash">
      <div class="ffm-spinner"></div>
      <div style="font-size:15px;font-weight:700;letter-spacing:.02em;">FFM NPI Ops</div>
      <div style="font-size:12px;color:#94a3b8;">Local preview — not connected to Google Sheets.</div>
    </div>
  </div>
  <script>
    // Live Holidays list from _FFM_STATE_STORE, read by build_local_preview.py.
    window.__FFM_PREVIEW_HOLIDAYS__ = {holidays_json};
  </script>
  {bundle}
</body>
</html>
"""

out = os.path.join(HERE, "LocalPreview.html")
with open(out, "w", encoding="utf-8") as fh:
    fh.write(html)

print("Wrote", out, "(%d bytes)" % os.path.getsize(out))
print("Holidays from _FFM_STATE_STORE:", len(holidays), "entries")
