/**
 * The language switch is only as good as two things: a translation that exists
 * for every key, and a shell that actually reads the selected language. This
 * test exercises both against the real source — the message table, the real
 * `translateMessage`, and the shell's own `navGroups` / `viewTitles` builders —
 * so a key added to one language only, or a shell label frozen to English,
 * fails here instead of showing up as a mixed-language screen.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(ROOT, 'Part1_Data.html'), 'utf8');
const appSource = readFileSync(join(ROOT, 'Part2_App.html'), 'utf8');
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
  `return ${blockAfter(source, 'const LANGUAGE_MESSAGES =').replace('const LANGUAGE_MESSAGES =', '')}`
)();
const languages = new Function(
  `return ${arrayAfter(source, 'const APP_LANGUAGES =').replace('const APP_LANGUAGES =', '')}`
)();
const languageCodes = new Function(
  'APP_LANGUAGES',
  `return ${source
    .slice(source.indexOf('const APP_LANGUAGE_CODES ='), source.indexOf(';', source.indexOf('const APP_LANGUAGE_CODES =')) + 1)
    .replace('const APP_LANGUAGE_CODES =', '')}`
)(languages);

// The real translator, not a copy of it: normalisation, fallback and {param}
// interpolation all behave exactly as the app does.
const normalizeSource = blockAfter(source, 'function normalizeLanguage(');
const translateSource = blockAfter(source, 'function translateMessage(');
function makeTranslator(messages) {
  return new Function(
    'LANGUAGE_MESSAGES',
    'APP_LANGUAGE_CODES',
    `${normalizeSource}\n${translateSource}\nreturn translateMessage;`
  )(messages, languageCodes);
}
const translateMessage = makeTranslator(table);

const englishKeys = Object.keys(table.en).sort();

check('every message key exists in all three language tables', () => {
  const problems = [];
  ['th', 'ja'].forEach((code) => {
    englishKeys.forEach((key) => {
      const value = table[code][key];
      if (typeof value !== 'string' || !value.trim()) problems.push(`${code}:${key}`);
    });
  });
  if (problems.length) {
    throw new Error(
      `${problems.length} missing/blank translation(s): ${problems.slice(0, 8).join(', ')}` +
        (problems.length > 8 ? ` (+${problems.length - 8})` : '')
    );
  }
});

check('the tables carry no key English does not define', () => {
  const extra = ['th', 'ja'].flatMap((code) =>
    Object.keys(table[code])
      .filter((key) => !(key in table.en))
      .map((key) => `${code}:${key}`)
  );
  if (extra.length) throw new Error(`extra keys: ${extra.slice(0, 8).join(', ')}`);
});

/** The labels the shell renders, taken from the shell's own builders. */
function renderShellLabels(language) {
  const t = (key, params) => translateMessage(language, key, params);
  const navGroups = new Function(
    't',
    `${arrayAfter(appSource, 'const navGroups = [').replace(
      'const navGroups = ',
      'return '
    )}`
  )(t);
  const viewTitles = new Function(
    't',
    `${blockAfter(appSource, 'const viewTitles = {')}
     return viewTitles;`
  )(t);
  return {
    groups: Object.fromEntries(navGroups.map((group) => [group.id, group.label])),
    titles: viewTitles
  };
}

// Both shell surfaces must resolve through the table for the selected language,
// rather than reading its label once at startup.
['en', 'th', 'ja'].forEach((code) => {
  check(`the shell renders ${code} nav groups and view titles from the table`, () => {
    const rendered = renderShellLabels(code);
    const labels = [
      ...Object.entries(rendered.groups).map(([id, label]) => [`nav.${id}`, label]),
      ...Object.entries(rendered.titles).map(([view, label]) => [`nav.${view}`, label])
    ];
    if (!labels.length) throw new Error('no shell labels were rendered');
    const problems = labels
      .filter(([key, label]) => label !== table[code][key])
      .map(([key, label]) => `${key} -> ${JSON.stringify(label)}`);
    if (problems.length) {
      throw new Error(`labels not resolved from ${code}: ${problems.slice(0, 6).join(', ')}`);
    }
  });
});

check('changing the language changes the rendered shell', () => {
  const en = renderShellLabels('en');
  const th = renderShellLabels('th');
  const ja = renderShellLabels('ja');

  const flatten = (shell) => [
    ...Object.entries(shell.groups),
    ...Object.entries(shell.titles).map(([view, label]) => [`view:${view}`, label])
  ];
  const english = new Map(flatten(en));
  const changed = (shell) =>
    flatten(shell).filter(([id, label]) => label !== english.get(id)).length;

  // A shell that reads the language once, or ignores it, would render the same
  // English labels for every code.
  const thChanged = changed(th);
  const jaChanged = changed(ja);
  const total = english.size;
  if (thChanged < Math.ceil(total / 2)) {
    throw new Error(`Thai changed only ${thChanged}/${total} shell labels`);
  }
  if (jaChanged < Math.ceil(total / 2)) {
    throw new Error(`Japanese changed only ${jaChanged}/${total} shell labels`);
  }
});

check('no shell label is left as its raw key', () => {
  ['en', 'th', 'ja'].forEach((code) => {
    const rendered = renderShellLabels(code);
    const raw = [
      ...Object.entries(rendered.groups),
      ...Object.entries(rendered.titles)
    ]
      .filter(([id, label]) => label === id)
      .map(([id]) => `${code}:${id}`);
    if (raw.length) throw new Error(`untranslated shell labels: ${raw.join(', ')}`);
  });
});

check('the shell reads one translator bound to its own language state', () => {
  if (!appSource.includes('const t = (key, params) => translateMessage(language, key, params);')) {
    throw new Error('App does not bind a translator to its language state');
  }
  // App renders the provider, so it sits above its own context: a useTranslate()
  // here would read the default and leave the shell frozen in English.
  if (appSource.includes('const t = useTranslate();')) {
    throw new Error('App consumes the context it provides');
  }
  if (appSource.includes("translateMessage(language, '")) {
    throw new Error('App still threads the language by hand');
  }
  if (!appSource.includes('<LanguageContext.Provider value={language}>')) {
    throw new Error('LanguageContext is not fed the selected language');
  }
  if (!appSource.includes('onChangeLanguage={changeLanguage}')) {
    throw new Error('Settings is not wired to the language switcher');
  }
});

check('switching language persists it and updates hook-free translations', () => {
  const start = appSource.indexOf('const changeLanguage = (code) => {');
  const end = appSource.indexOf('  };', start);
  if (start === -1 || end === -1) throw new Error('changeLanguage not found');
  const body = appSource.slice(start, end);
  if (!body.includes('setActiveLanguage(next)')) {
    throw new Error('changeLanguage does not update the hook-free translator');
  }
  if (!body.includes("localStorage.setItem('ffm-language', next)")) {
    throw new Error('changeLanguage does not persist the choice');
  }
  const init = source.slice(source.indexOf('function setActiveLanguage('));
  if (!init.includes('setActiveLanguage(readStoredLanguage());')) {
    throw new Error('the module does not start on the stored language');
  }
});

check('an unsupported language falls back to English', () => {
  const expected = table.en['nav.overview'];
  ['fr', '', null, 'de-DE'].forEach((code) => {
    const actual = translateMessage(code, 'nav.overview');
    if (actual !== expected) {
      throw new Error(`language ${JSON.stringify(code)} rendered ${JSON.stringify(actual)}`);
    }
  });
});

check('a missing or blank translation falls back to English', () => {
  const patched = {
    en: { ...table.en },
    th: { ...table.th, 'nav.overview': '', 'nav.gates': undefined },
    ja: { ...table.ja, 'nav.overview': '' }
  };
  const probe = makeTranslator(patched);
  [
    ['th', 'nav.overview'],
    ['th', 'nav.gates'],
    ['ja', 'nav.overview']
  ].forEach(([code, key]) => {
    const actual = probe(code, key);
    const expected = table.en[key];
    if (actual !== expected) {
      throw new Error(`${code}:${key} did not fall back (${JSON.stringify(actual)})`);
    }
  });
});

/** Source of each showToast(...) / showToast?.(...) call, without the outer parens. */
function showToastArgsList(source) {
  const calls = [];
  const pattern = /showToast\s*(?:\?\.)?\s*\(/g;
  let match;
  while ((match = pattern.exec(source))) {
    const open = source.indexOf('(', match.index);
    let depth = 0;
    let quote = '';
    let escaped = false;
    for (let i = open; i < source.length; i += 1) {
      const ch = source[i];
      if (quote) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === quote) quote = '';
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`') {
        quote = ch;
        continue;
      }
      if (ch === '(') depth += 1;
      else if (ch === ')') {
        depth -= 1;
        if (depth === 0) {
          calls.push(source.slice(open + 1, i));
          pattern.lastIndex = i + 1;
          break;
        }
      }
    }
  }
  return calls;
}

/** Split a call's argument text at top-level commas. */
function topLevelArgs(text) {
  const args = [];
  let start = 0;
  let depth = 0;
  let quote = '';
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '(' || ch === '[' || ch === '{') depth += 1;
    else if (ch === ')' || ch === ']' || ch === '}') depth -= 1;
    else if (ch === ',' && depth === 0) {
      args.push(text.slice(start, i));
      start = i + 1;
    }
  }
  args.push(text.slice(start));
  return args;
}

function isToastTextBuilder(arg) {
  const trimmed = arg.trim();
  return (
    /^\(\s*t\s*\)\s*=>/.test(trimmed) ||
    /^t\s*=>/.test(trimmed) ||
    /^function\s*\(\s*t\s*\)/.test(trimmed)
  );
}

/** A t()/tr() call made while showToast is invoked, not inside its (t) => builder. */
function creationTimeTranslation(call) {
  const args = topLevelArgs(call);
  const start = isToastTextBuilder(args[0] || '') ? 1 : 0;
  for (let i = start; i < args.length; i += 1) {
    const hit = args[i].match(/(^|[^A-Za-z0-9_$.])(?:t|tr)\s*\(/);
    if (hit) return hit[0];
  }
  return null;
}

check('toast call-site scan catches translations inside larger expressions', () => {
  const sample = [
    "showToast(violated ? t('ganttTask.depWarn') : 'Added dependency link', 'success');",
    "showToast(toastText('ok'), 'success', { action: { label: tr('ui.undo') } });",
    "showToast((t) => t('ok'), 'success', { action: { label: toastText('ui.undo') } });"
  ].join('\n');
  const hits = showToastArgsList(sample).filter((call) => creationTimeTranslation(call));
  if (hits.length !== 2) {
    throw new Error(`expected 2 creation-time translation calls, got ${hits.length}`);
  }
});

check('a visible toast re-renders into the new language', () => {
  const resolveSource = blockAfter(appSource, 'function resolveToastText(');
  const toastTextSource = blockAfter(appSource, 'function toastText(');
  const { resolveToastText, toastText } = new Function(
    `${resolveSource}\n${toastTextSource}\nreturn { resolveToastText, toastText };`
  )();
  const t = (code) => (key, params) => translateMessage(code, key, params);
  const params = { label: 'P1' };
  const toast = {
    message: toastText('ganttTask.deleted', params),
    action: { label: toastText('ui.dismissNotification') }
  };
  const builder = (translate) => translate('ganttTask.deleted', params);
  const rendered = {};
  ['en', 'th', 'ja'].forEach((code) => {
    const tr = t(code);
    const text = resolveToastText(toast.message, tr);
    if (text !== translateMessage(code, 'ganttTask.deleted', params)) {
      throw new Error(`${code} toast descriptor rendered ${JSON.stringify(text)}`);
    }
    const fromBuilder = resolveToastText(builder, tr);
    if (fromBuilder !== translateMessage(code, 'ganttTask.deleted', params)) {
      throw new Error(`${code} toast builder rendered ${JSON.stringify(fromBuilder)}`);
    }
    if (resolveToastText('Added dependency link', tr) !== 'Added dependency link') {
      throw new Error('plain toast text must stay unchanged');
    }
    rendered[code] = { message: text, label: resolveToastText(toast.action.label, tr) };
  });
  if (rendered.th.message === rendered.en.message || rendered.ja.message === rendered.en.message) {
    throw new Error('toast message did not change with the language');
  }
  if (rendered.th.label === rendered.en.label || rendered.ja.label === rendered.en.label) {
    throw new Error('toast action label did not change with the language');
  }
  if (resolveToastText(toast.message, t('th')) === resolveToastText(toast.message, t('en'))) {
    throw new Error('the same toast must follow a later language switch');
  }
});

check('toast dismiss button uses translated aria-label in every language', () => {
  if (table.en['ui.dismissNotification'] !== 'Dismiss notification') {
    throw new Error('English dismiss label changed');
  }
  if (table.th['ui.dismissNotification'] === table.en['ui.dismissNotification']) {
    throw new Error('Thai dismiss label is not translated');
  }
  if (table.ja['ui.dismissNotification'] === table.en['ui.dismissNotification']) {
    throw new Error('Japanese dismiss label is not translated');
  }
  if (!appSource.includes("aria-label={t('ui.dismissNotification')}")) {
    throw new Error('toast close button does not use the translated aria-label');
  }
  if (appSource.includes('aria-label="Dismiss notification"')) {
    throw new Error('toast close button still hardcodes English');
  }
  if (
    !appSource.includes('{resolveToastText(toast.message, t)}') ||
    !appSource.includes('{resolveToastText(toast.action.label, t)}')
  ) {
    throw new Error('toast render does not translate its message and action label at render time');
  }
});

check('toast call sites do not translate once at creation time', () => {
  const part3 = readFileSync(join(ROOT, 'Part3_ViewsA.html'), 'utf8');
  [
    ['Part2_App.html', appSource],
    ['Part3_ViewsA.html', part3]
  ].forEach(([name, src]) => {
    for (const call of showToastArgsList(src)) {
      const hit = creationTimeTranslation(call);
      if (hit) throw new Error(`${name} still builds a toast in the current language: ${hit.trim()}`);
    }
    const labelHit = src.match(/label:\s*(?:t|tr)\(\s*'ui\.(?:undo|dismissNotification)'/);
    if (labelHit) throw new Error(`${name} still freezes a toast action label: ${labelHit[0]}`);
  });
});

if (failures) {
  console.log(`\n${failures} language switch check(s) failed`);
  process.exit(1);
}
console.log('\nLanguage switch renders all three languages');
