/**
 * The exported 3-page KPI report is a plain HTML file built by reportDeckHtml
 * (Part6_Reports.html). It leaves the app, so nothing on screen warns when a
 * template placeholder such as `{tr('view.printPdf')}` skips interpolation and
 * prints as literal text, or when a heading no longer resolves in Thai or
 * Japanese.
 *
 * This test extracts the real reportDeckHtml and the real translator, builds
 * the report in English, Thai and Japanese in both Trend and Comparison mode,
 * and checks the print button, headings and table headers against the message
 * table.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const part1 = readFileSync(join(ROOT, 'Part1_Data.html'), 'utf8');
const part6 = readFileSync(join(ROOT, 'Part6_Reports.html'), 'utf8');

let failures = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL ${name}: ${error.message}`);
  }
}

/** The text of one top-level block starting at `marker`, closed by the matching brace. */
function blockAfter(text, marker) {
  const start = text.indexOf(marker);
  if (start === -1) throw new Error(`block not found: ${marker}`);
  const open = text.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  throw new Error(`unclosed block: ${marker}`);
}

/** The text of one array literal starting at `marker`, through its closing `];`. */
function arrayAfter(text, marker) {
  const start = text.indexOf(marker);
  if (start === -1) throw new Error(`array not found: ${marker}`);
  const end = text.indexOf('];', start);
  if (end === -1) throw new Error(`unclosed array: ${marker}`);
  return text.slice(start, end + 2);
}

const table = new Function(
  `return ${blockAfter(part1, 'const LANGUAGE_MESSAGES =').replace('const LANGUAGE_MESSAGES =', '')}`
)();
const languages = new Function(
  `return ${arrayAfter(part1, 'const APP_LANGUAGES =').replace('const APP_LANGUAGES =', '')}`
)();
const languageCodes = new Function(
  'APP_LANGUAGES',
  `return ${part1
    .slice(part1.indexOf('const APP_LANGUAGE_CODES ='), part1.indexOf(';', part1.indexOf('const APP_LANGUAGE_CODES =')) + 1)
    .replace('const APP_LANGUAGE_CODES =', '')}`
)(languages);

const normalizeSource = blockAfter(part1, 'function normalizeLanguage(');
const translateSource = blockAfter(part1, 'function translateMessage(');
const translateMessage = new Function(
  'LANGUAGE_MESSAGES',
  'APP_LANGUAGE_CODES',
  `${normalizeSource}\n${translateSource}\nreturn translateMessage;`
)(table, languageCodes);

/** The real reportDeckHtml source, from its top-level function to ReportsView. */
const deckStart = part6.indexOf('\nfunction reportDeckHtml(');
const deckEnd = part6.indexOf('\nfunction ReportsView(', deckStart);
if (deckStart === -1 || deckEnd === -1) throw new Error('reportDeckHtml not found in Part6_Reports.html');
const deckSource = part6.slice(deckStart, deckEnd);

const reportEsc = (value) =>
  String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const reportParetoSvg = () => '<svg aria-hidden="true"></svg>';
const describeAppBuild = () => 'test · build test';
const REPORT_KPI_DEFS = [{ id: 'fpy', short: 'FPY', targetLabel: '≥ 98.0%', source: 'Production records' }];

const COMPARISON = {
  chartSvg: '<svg aria-hidden="true"></svg>',
  legend: [{ color: '#2563eb', label: 'X4151' }],
  line: 'Comparison by product group.'
};

const MODEL = {
  generatedAt: '2026-12-21 13:00',
  periodLabel: 'FY2026 2026-04-01 to 2027-03-31',
  scopeLabel: 'All programs',
  summary: {
    headline: '4 of 6 KPIs are on target.',
    good: 4,
    total: 6,
    bullets: ['4 of 6 KPIs are on target.', 'First Pass Yield (FPY) is below target.'],
    risks: ['First Pass Yield (FPY) is below target.']
  },
  kpis: [
    {
      id: 'fpy',
      label: 'First Pass Yield (FPY)',
      display: '95.1%',
      targetLabel: '98.0%',
      coverage: '24 runs in scope',
      hasData: true,
      onTarget: false,
      deltaLabel: '-2.9%',
      chartSvg: '<svg aria-hidden="true"></svg>',
      analysis: ['First Pass Yield (FPY) is below target.'],
      comparison: COMPARISON
    }
  ],
  deep: {
    spanDays: 365,
    priorStart: '2025-04-01',
    priorEnd: '2026-03-31',
    priorRuns: 20,
    priorClaims: 4,
    families: [{ label: 'X4151', share: 60, fpy: 95.4, fy: 96.2, claims: 2 }],
    comparisons: [
      { label: 'First Pass Yield (FPY)', digits: 1, current: 95.1, prior: 98.0, hasPrior: true, improved: false, deltaLabel: '-2.9%' }
    ],
    downtime: [{ label: 'Fan test station', minutes: 120, share: 50 }],
    insights: ['First Pass Yield (FPY) moved down against the prior window.'],
    defects: [{ label: 'Scratch', value: 12 }],
    totals: { input: 27636, fallout: 1353, salvageRate: 80, downtimeMin: 240 },
    claims: { total: 3 }
  }
};

function buildDeck(language, chartMode) {
  const tr = (key, params) => translateMessage(language, key, params);
  const factory = new Function(
    'tr',
    'reportEsc',
    'reportParetoSvg',
    'describeAppBuild',
    'REPORT_KPI_DEFS',
    `${deckSource}\nreturn reportDeckHtml;`
  );
  const reportDeckHtml = factory(tr, reportEsc, reportParetoSvg, describeAppBuild, REPORT_KPI_DEFS);
  return reportDeckHtml(MODEL, chartMode);
}

/** Raw template placeholders that were not replaced before export. */
function rawKeyHits(html) {
  return html.match(/\{\s*tr\s*\([^)]*\)\s*\}/g) || [];
}

check('the raw-key scan catches a placeholder and accepts real text', () => {
  const bad = "<button type=\"button\" onclick=\"window.print()\">{tr('view.printPdf')}</button>";
  if (rawKeyHits(bad).length !== 1) throw new Error('the scan missed a raw placeholder');
  const good = "<button type=\"button\" onclick=\"window.print()\">Print / Save as PDF</button>";
  if (rawKeyHits(good).length !== 0) throw new Error('the scan flagged real text');
});

const EXPECTED_TAGS = [
  ['print button', (t) => `<button type="button" onclick="window.print()">${t('view.printPdf')}</button>`],
  ['title heading', (t) => `<h1>${t('view.kpiSnapshot')}</h1>`],
  ['key takeaways heading', (t) => `<h3>${t('view.keyTakeaways')}</h3>`],
  ['watch list heading', (t) => `<h3>${t('view.watchList')}</h3>`],
  ['KPI detail heading', (t) => `<h2>${t('view.kpiDetail')}</h2>`],
  ['scope deep dive eyebrow', (t) => `<div class="eyebrow">${t('view.scopeDeepDive')}</div>`],
  ['composition heading', (t) => `<h2>${t('view.composition')}</h2>`],
  ['volume and quality heading', (t) => `<h3>${t('view.volumeQuality')}</h3>`],
  ['fallout Pareto heading', (t) => `<h3>${t('view.falloutPareto')}</h3>`],
  ['top downtime heading', (t) => `<h3 style="margin-top:8px">${t('view.topDowntime')}</h3>`],
  ['deep analysis heading', (t) => `<h3>${t('view.deepAnalysis')}</h3>`],
  ['method heading', (t) => `<h3>${t('view.method')}</h3>`],
  ['Actual table header', (t) => `<th style="text-align:right">${t('ui.actual')}</th>`],
  ['Status table header', (t) => `<th>${t('ui.status')}</th>`],
  ['Family table header', (t) => `<th>${t('ui.family')}</th>`],
  ['Now table header', (t) => `<th style="text-align:right">${t('ui.now')}</th>`]
];

const rendered = {};
for (const language of ['en', 'th', 'ja']) {
  for (const mode of ['trend', 'comparison']) {
    rendered[`${language}:${mode}`] = buildDeck(language, mode);
  }
  const html = rendered[`${language}:comparison`];

  check(`${language}: exported report has three pages and no raw tr() keys`, () => {
    const pages = html.match(/<section class="page/g) || [];
    if (pages.length !== 3) throw new Error(`expected 3 pages, got ${pages.length}`);
    const raw = rawKeyHits(html);
    if (raw.length) throw new Error(`raw placeholders: ${raw.slice(0, 5).join(', ')}`);
    if (/\{tr\(/.test(html)) throw new Error('the export still contains a raw {tr( token');
  });

  check(`${language}: exported report shows translated headings, table headers and print button`, () => {
    const t = (key) => translateMessage(language, key);
    const problems = [];
    for (const [label, expected] of EXPECTED_TAGS) {
      if (!html.includes(expected(t))) problems.push(label);
    }
    if (problems.length) throw new Error(`missing or wrong text: ${problems.join(', ')}`);
  });

  check(`${language}: trend mode keeps the same headings and print button`, () => {
    const trend = rendered[`${language}:trend`];
    const raw = rawKeyHits(trend);
    if (raw.length) throw new Error(`raw placeholders: ${raw.slice(0, 5).join(', ')}`);
    const t = (key) => translateMessage(language, key);
    if (!trend.includes(`<button type="button" onclick="window.print()">${t('view.printPdf')}</button>`)) {
      throw new Error('print button text changed in trend mode');
    }
    if (!trend.includes(`<h2>${t('view.kpiDetail')}</h2>`)) {
      throw new Error('KPI detail heading changed in trend mode');
    }
  });
}

check('Thai and Japanese exports differ from English', () => {
  const printOf = (lang) => {
    const match = rendered[`${lang}:comparison`].match(/<button type="button" onclick="window.print\(\)">([\s\S]*?)<\/button>/);
    return match ? match[1] : '';
  };
  const h1Of = (lang) => {
    const match = rendered[`${lang}:comparison`].match(/<h1>([\s\S]*?)<\/h1>/);
    return match ? match[1] : '';
  };
  ['th', 'ja'].forEach((language) => {
    if (!printOf(language) || printOf(language) === printOf('en')) {
      throw new Error(`${language} print button is not translated`);
    }
    if (!h1Of(language) || h1Of(language) === h1Of('en')) {
      throw new Error(`${language} title heading is not translated`);
    }
  });
});

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall report export checks passed');
