"""Build a standalone LocalPreview.html from Styles.html + Bundle.html.

Index.html uses Google Apps Script server-side includes (<?!= include(...) ?>)
that a plain browser cannot render. This script inlines the already-compiled
Tailwind CSS (Styles.html) and the compiled React bundle (Bundle.html) into a
single file that runs from any static file server.

The app detects the absence of window.google.script.run and runs in
"local preview" mode against the INITIAL_* fixtures in Part1_Data.html.
"""
import hashlib
import os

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


# SheetJS is ~486 KB minified; embed it once in the local preview so the
# client-side loadSheetJsLib() can find window.XLSX without needing the GAS bridge.
sheetjs_html = read("SheetJs.html")
import re
m = re.search(r"<script[^>]*>([\s\S]*)</script>", sheetjs_html, flags=re.IGNORECASE | re.DOTALL)
sheetjs_source = m.group(1) if m else ""


styles = read("Styles.html")
bundle = read("Bundle.html")

# The preview records what it was built from, so the drift test can prove it is
# current without reimplementing this template. The builder hashes itself too, so
# editing this script without regenerating the preview is caught.
stamp = (
    "<!-- local-preview sources:"
    f" styles={digest('Styles.html')}"
    f" sheetjs={digest('SheetJs.html')}"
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
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      min-height: 100vh; padding: 24px; background-color: #0f172a; color: #f8fafc; gap: 14px;
    }}
    .ffm-spinner {{
      width: 36px; height: 36px; border: 3px solid rgba(148,163,184,.25);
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
    /* Utilities the compiled Tailwind bundle does not ship. Declared here so
       the shell keeps its intended layout; mirrored in build_local_preview.py. */
    .max-w-\\[75ch\\] {{ max-width: 75ch; }}
    .self-start {{ align-self: flex-start; }}
    .-top-1 {{ top: -0.25rem; }}
    .-right-1 {{ right: -0.25rem; }}
    .rotate-180 {{
      --tw-rotate: 180deg;
      transform: translate(var(--tw-translate-x), var(--tw-translate-y)) rotate(var(--tw-rotate)) skewX(var(--tw-skew-x)) skewY(var(--tw-skew-y)) scaleX(var(--tw-scale-x)) scaleY(var(--tw-scale-y));
    }}
    .shadow-2xs {{
      --tw-shadow: 0 1px rgba(0,0,0,.05);
      --tw-shadow-colored: 0 1px var(--tw-shadow-color);
      box-shadow: var(--tw-ring-offset-shadow, 0 0 #0000), var(--tw-ring-shadow, 0 0 #0000), var(--tw-shadow);
    }}
    .shadow-xs {{
      --tw-shadow: 0 1px 2px 0 rgba(0,0,0,.05);
      --tw-shadow-colored: 0 1px 2px 0 var(--tw-shadow-color);
      box-shadow: var(--tw-ring-offset-shadow, 0 0 #0000), var(--tw-ring-shadow, 0 0 #0000), var(--tw-shadow);
    }}
    /* Remaining gap between the frozen bundle and the classes the views use.
       Values are Tailwind v3 defaults, so each rule behaves as the rebuilt
       stylesheet would. Mirrored in build_local_preview.py. */
    .-mx-4 {{ margin-left: -1rem; margin-right: -1rem; }}
    .-my-2 {{ margin-top: -0.5rem; margin-bottom: -0.5rem; }}
    .py-6 {{ padding-top: 1.5rem; padding-bottom: 1.5rem; }}
    .pb-1 {{ padding-bottom: 0.25rem; }}
    .items-stretch {{ align-items: stretch; }}
    .min-h-0 {{ min-height: 0px; }}
    .min-h-\\[22px\\] {{ min-height: 22px; }}
    .min-h-\\[28px\\] {{ min-height: 28px; }}
    .min-w-\\[880px\\] {{ min-width: 880px; }}
    .max-h-48 {{ max-height: 12rem; }}
    .max-h-72 {{ max-height: 18rem; }}
    .w-\\[60px\\] {{ width: 60px; }}
    .w-\\[268px\\] {{ width: 268px; }}
    .w-\\[6\\.5rem\\] {{ width: 6.5rem; }}
    .w-\\[min\\(92vw\\,22rem\\)\\] {{ width: min(92vw, 22rem); }}
    .w-\\[min\\(92vw\\,32rem\\)\\] {{ width: min(92vw, 32rem); }}
    .left-1 {{ left: 0.25rem; }}
    .left-1\\/2 {{ left: 50%; }}
    .right-4 {{ right: 1rem; }}
    .top-14 {{ top: 3.5rem; }}
    .top-full {{ top: 100%; }}
    .bottom-full {{ bottom: 100%; }}
    .-translate-x-1\\/2 {{
      --tw-translate-x: -50%;
      transform: translate(var(--tw-translate-x), var(--tw-translate-y)) rotate(var(--tw-rotate)) skewX(var(--tw-skew-x)) skewY(var(--tw-skew-y)) scaleX(var(--tw-scale-x)) scaleY(var(--tw-scale-y));
    }}
    .whitespace-normal {{ white-space: normal; }}
    .underline {{ text-decoration-line: underline; }}
    .rounded-xs {{ border-radius: 0.125rem; }}
    .text-current\\/70 {{ color: color-mix(in srgb, currentColor 70%, transparent); }}
    .border-current\\/10 {{ border-color: color-mix(in srgb, currentColor 10%, transparent); }}
    .border-l-2 {{ border-left-width: 2px; }}
    .bg-amber-900 {{ background-color: rgb(120 53 15 / 1); }}
    .bg-white\\/95 {{ background-color: rgba(255, 255, 255, 0.95); }}
    .bg-emerald-500\/85 {{ background-color: rgba(16, 185, 129, 0.85); }}
    .bg-slate-900\/80 {{ background-color: rgba(15, 23, 42, 0.8); }}
    .border-emerald-500 {{ border-color: rgb(16 185 129 / 1); }}
    .border-orange-500 {{ border-color: rgb(249 115 22 / 1); }}
    .border-yellow-500 {{ border-color: rgb(234 179 8 / 1); }}
    .border-sky-400\\/60 {{ border-color: rgba(56, 189, 248, 0.6); }}
    .border-sky-400\\/70 {{ border-color: rgba(56, 189, 248, 0.7); }}
    .border-rose-300\\/70 {{ border-color: rgba(253, 164, 175, 0.7); }}
    .text-sky-600 {{ color: rgb(2 132 199 / 1); }}
    .hover\\:border-emerald-400:hover {{ border-color: rgb(52 211 153 / 1); }}
    .hover\\:border-orange-500:hover {{ border-color: rgb(249 115 22 / 1); }}
    .hover\\:border-yellow-500:hover {{ border-color: rgb(234 179 8 / 1); }}
    .hover\\:bg-amber-200:hover {{ background-color: rgb(254 230 138 / 1); }}
    .ring-emerald-500\\/40 {{ --tw-ring-color: rgba(16, 185, 129, 0.4); }}
    .ring-orange-500\\/40 {{ --tw-ring-color: rgba(249, 115, 22, 0.4); }}
    .ring-yellow-500\\/40 {{ --tw-ring-color: rgba(234, 179, 8, 0.4); }}
    .ring-rose-300 {{ --tw-ring-color: rgb(253 164 175 / 1); }}
    .ring-slate-900\\/60 {{ --tw-ring-color: rgba(15, 23, 42, 0.6); }}
    .dark\\:bg-slate-100:is(.dark *) {{ background-color: rgb(241 245 249 / 1); }}
    .dark\\:bg-slate-500:is(.dark *) {{ background-color: rgb(100 116 139 / 1); }}
    .dark\\:bg-slate-900\\/95:is(.dark *) {{ background-color: rgba(15, 23, 42, 0.95); }}
    .dark\\:text-slate-900:is(.dark *) {{ color: rgb(15 23 42 / 1); }}
    .dark\\:border-slate-100:is(.dark *) {{ border-color: rgb(241 245 249 / 1); }}
    .dark\\:border-slate-700\\/80:is(.dark *) {{ border-color: rgba(51, 65, 85, 0.8); }}
    .dark\\:border-sky-500\\/50:is(.dark *) {{ border-color: rgba(14, 165, 233, 0.5); }}
    .dark\\:border-sky-500\\/60:is(.dark *) {{ border-color: rgba(14, 165, 233, 0.6); }}
    .dark\\:bg-amber-500\\/20:is(.dark *) {{ background-color: rgba(245, 158, 11, 0.2); }}
    .dark\\:bg-rose-500\\/10:is(.dark *) {{ background-color: rgba(244, 63, 94, 0.1); }}
    .dark\\:bg-rose-500\\/20:is(.dark *) {{ background-color: rgba(244, 63, 94, 0.2); }}
    .dark\\:border-amber-500\\/60:is(.dark *) {{ border-color: rgba(245, 158, 11, 0.6); }}
    .dark\\:border-rose-500\\/40:is(.dark *) {{ border-color: rgba(244, 63, 94, 0.4); }}
    .dark\\:border-rose-500\\/60:is(.dark *) {{ border-color: rgba(244, 63, 94, 0.6); }}
    .dark\\:ring-rose-700:is(.dark *) {{ --tw-ring-color: rgb(190 18 60 / 1); }}
    .dark\\:ring-white\\/70:is(.dark *) {{ --tw-ring-color: rgba(255, 255, 255, 0.7); }}
    .dark\\:hover\\:bg-slate-800\\/40:hover:is(.dark *) {{ background-color: rgba(30, 41, 59, 0.4); }}
    .dark\\:hover\\:text-white:hover:is(.dark *) {{ color: rgb(255 255 255 / 1); }}
    .dark\\:border-emerald-400:is(.dark *) {{ border-color: rgb(52 211 153 / 1); }}
    .dark\\:hover\\:border-emerald-600:hover:is(.dark *) {{ border-color: rgb(5 150 105 / 1); }}
    .dark\\:hover\\:border-orange-500:hover:is(.dark *) {{ border-color: rgb(249 115 22 / 1); }}
    .dark\\:hover\\:border-yellow-500:hover:is(.dark *) {{ border-color: rgb(234 179 8 / 1); }}
    .dark\\:hover\\:bg-amber-500\\/30:hover:is(.dark *) {{ background-color: rgba(245, 158, 11, 0.3); }}
    .group:focus-within .group-focus-within\\:opacity-100 {{ opacity: 1; }}
    @media (min-width: 640px) {{
      .sm\\:hidden {{ display: none; }}
      .sm\\:inline-flex {{ display: inline-flex; }}
      .sm\\:w-full {{ width: 100%; }}
      .sm\\:gap-1 {{ gap: 0.25rem; }}
      .sm\\:max-w-\\[9rem\\] {{ max-width: 9rem; }}
    }}
    @media (min-width: 1024px) {{
      .lg\\:text-2xl {{ font-size: 1.5rem; line-height: 2rem; }}
    }}
    @media (min-width: 1280px) {{
      .xl\\:inline {{ display: inline; }}
    }}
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
  {bundle}
</body>
</html>
"""

out = os.path.join(HERE, "LocalPreview.html")
with open(out, "w", encoding="utf-8") as fh:
    fh.write(html)

print("Wrote", out, "(%d bytes)" % os.path.getsize(out))