/**
 * A shared link is only worth copying if the fragment survives the trip back.
 *
 * Two writers own one fragment — the header scope bar and the Cpk view — so each
 * has to merge its own keys rather than replace the other's, leave the defaults
 * out so the link names only the filters that are actually on, and fall back to
 * the view's own default when the link carries a value this build does not know
 * (an older link, a renamed view, a hand-edited hash).
 *
 * This drives the real readDeepLinkHash / writeDeepLinkHash from
 * Part1_Data.html against a fake window, then rebuilds the module from the URL
 * they produced, which is the same path a reload takes.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(ROOT, 'Part1_Data.html'), 'utf8');

const blockStart = source.indexOf('const DEEP_LINK_VIEW_IDS = [');
const blockEnd = source.indexOf('const LANGUAGE_MESSAGES = {', blockStart);
if (blockStart === -1 || blockEnd === -1) {
  throw new Error('the deep-link helpers were not found in Part1_Data.html');
}
const helpers = source.slice(blockStart, blockEnd);

const APP_ORIGIN = 'https://script.google.com/macros/s/AKfycbdeep/exec';

let checks = 0;
const check = (label, fn) => {
  fn();
  checks += 1;
  console.log(`PASS ${label}`);
};

/** A window that keeps location in step with what replaceState was given. */
function makeWindow(href, { history = true } = {}) {
  const win = {
    href,
    location: {},
    history: history
      ? {
          replaceState(_state, _title, next) {
            win.href = new URL(next, win.href).href;
            syncLocation(win);
          }
        }
      : undefined
  };
  syncLocation(win);
  return win;
}

function syncLocation(win) {
  const url = new URL(win.href);
  win.location.pathname = url.pathname;
  win.location.search = url.search;
  win.location.hash = url.hash;
}

/** Evaluate the real helpers in a fresh module scope, as a page load would. */
function loadDeepLinks(win) {
  return new Function(
    'window',
    `${helpers}
return {
  DEEP_LINK,
  readDeepLinkHash,
  writeDeepLinkHash,
  deepLinkChoice,
  DEEP_LINK_VIEW_IDS,
  DEEP_LINK_PORTFOLIOS,
  DEEP_LINK_CPK_TABS,
  DEEP_LINK_CPK_BANDS
};`
  )(win);
}

/** Reload a page from the URL a writer left behind. */
const reload = (win) => loadDeepLinks(makeWindow(win.href));

/** The fragment as an object, for an exact comparison of what is on the link. */
const fragmentOf = (win) => Object.fromEntries(new URLSearchParams(win.location.hash.replace(/^#/, '')));

/** What the header writes on a first render: the default view, default scope. */
const SCOPE_DEFAULTS = {
  portfolio: 'ALL',
  family: 'ALL',
  model: 'ALL',
  phase: 'ALL',
  side: 'ALL',
  process: 'ALL',
  from: '',
  to: ''
};

const reachable = (api, key, allowed, fallback) =>
  api.deepLinkChoice(api.DEEP_LINK, key, allowed, fallback);

// --- the header scope -------------------------------------------------------

check('scope: every filter written to the hash reads back unchanged', () => {
  const win = makeWindow(APP_ORIGIN);
  const api = loadDeepLinks(win);
  const scope = {
    portfolio: 'NPI',
    family: 'MB16"',
    model: 'MB16-RHS',
    phase: 'EVT',
    side: 'LHS',
    process: 'Assembly',
    from: '2026-01-01',
    to: '2026-03-31'
  };

  api.writeDeepLinkHash(scope);

  assert.deepEqual(reload(win).DEEP_LINK, scope);
});

check('scope: a default scope is left out of the link entirely', () => {
  const win = makeWindow(APP_ORIGIN);
  const api = loadDeepLinks(win);

  api.writeDeepLinkHash({ view: '', ...SCOPE_DEFAULTS });

  assert.equal(win.location.hash, '', 'a default scope must not add a fragment');
  assert.equal(win.href, APP_ORIGIN, 'the URL must not gain a bare #');
  assert.deepEqual(reload(win).DEEP_LINK, {});
});

check('scope: an empty hash opens the default scope', () => {
  const api = loadDeepLinks(makeWindow(APP_ORIGIN));

  assert.equal(api.DEEP_LINK.portfolio, undefined);
  assert.equal(reachable(api, 'portfolio', api.DEEP_LINK_PORTFOLIOS, 'ALL'), 'ALL');
});

check('scope: a portfolio value this build does not know falls back to All', () => {
  const api = loadDeepLinks(makeWindow(`${APP_ORIGIN}#portfolio=GLOBAL&family=iMac`));

  // The hash is read verbatim — deciding what a value means is the view's job.
  assert.equal(api.DEEP_LINK.portfolio, 'GLOBAL');
  assert.equal(api.DEEP_LINK.family, 'iMac', 'one stale key must not hide the rest');
  assert.equal(reachable(api, 'portfolio', api.DEEP_LINK_PORTFOLIOS, 'ALL'), 'ALL');
});

check('scope: every portfolio the header offers survives the trip', () => {
  for (const portfolio of ['ALL', 'NPI', 'MP']) {
    const win = makeWindow(APP_ORIGIN);
    const api = loadDeepLinks(win);
    api.writeDeepLinkHash({ portfolio });
    assert.equal(reachable(reload(win), 'portfolio', api.DEEP_LINK_PORTFOLIOS, 'ALL'), portfolio);
  }
});

// --- the Cpk family / band / sub-tab ---------------------------------------

check('Cpk: sub-tab, family and band survive a round trip', () => {
  const win = makeWindow(`${APP_ORIGIN}#portfolio=NPI`);
  const api = loadDeepLinks(win);

  api.writeDeepLinkHash({ cpkTab: 'specs', cpkFamily: 'MB14"', cpkBand: 'yellow' });

  const back = reload(win);
  assert.equal(back.DEEP_LINK.cpkTab, 'specs');
  assert.equal(back.DEEP_LINK.cpkFamily, 'MB14"', 'a family with a quote must survive encoding');
  assert.equal(back.DEEP_LINK.cpkBand, 'yellow');
  assert.equal(back.DEEP_LINK.portfolio, 'NPI', 'the scope writer’s keys must survive');
  assert.equal(reachable(back, 'cpkTab', back.DEEP_LINK_CPK_TABS, 'transposed'), 'specs');
  assert.equal(reachable(back, 'cpkBand', back.DEEP_LINK_CPK_BANDS, null), 'yellow');
});

check('Cpk: the defaults are omitted and read back as the matrix defaults', () => {
  const win = makeWindow(APP_ORIGIN);
  const api = loadDeepLinks(win);

  api.writeDeepLinkHash({ cpkTab: '', cpkFamily: '', cpkBand: '' });

  assert.equal(win.location.hash, '', 'the default matrix must not add a fragment');
  const back = reload(win);
  assert.equal(reachable(back, 'cpkTab', back.DEEP_LINK_CPK_TABS, 'transposed'), 'transposed');
  assert.equal(reachable(back, 'cpkBand', back.DEEP_LINK_CPK_BANDS, null), null);
  assert.equal(back.DEEP_LINK.cpkFamily || 'ALL', 'ALL');
});

check('Cpk: an unknown sub-tab or band degrades instead of blanking the matrix', () => {
  const api = loadDeepLinks(makeWindow(`${APP_ORIGIN}#cpkTab=matrix&cpkBand=purple`));

  assert.equal(api.DEEP_LINK.cpkTab, 'matrix');
  assert.equal(reachable(api, 'cpkTab', api.DEEP_LINK_CPK_TABS, 'transposed'), 'transposed');
  assert.equal(reachable(api, 'cpkBand', api.DEEP_LINK_CPK_BANDS, null), null);
});

check('Cpk: each band the summary cards can focus survives the trip', () => {
  for (const band of ['green', 'yellow', 'orange']) {
    const win = makeWindow(APP_ORIGIN);
    const api = loadDeepLinks(win);
    api.writeDeepLinkHash({ cpkTab: 'specs', cpkBand: band });
    assert.equal(reachable(reload(win), 'cpkBand', api.DEEP_LINK_CPK_BANDS, null), band);
  }
});

// --- one fragment, two writers --------------------------------------------

check('the two writers merge their keys instead of clobbering each other', () => {
  const win = makeWindow(APP_ORIGIN);
  const api = loadDeepLinks(win);

  api.writeDeepLinkHash({ view: 'cpk', portfolio: 'MP', family: 'iMac' });
  api.writeDeepLinkHash({ cpkTab: 'specs', cpkFamily: 'iMac', cpkBand: 'green' });

  assert.deepEqual(fragmentOf(win), {
    view: 'cpk',
    portfolio: 'MP',
    family: 'iMac',
    cpkTab: 'specs',
    cpkFamily: 'iMac',
    cpkBand: 'green'
  });

  // Returning the Cpk view to its defaults drops only the Cpk keys.
  api.writeDeepLinkHash({ cpkTab: '', cpkFamily: '', cpkBand: '' });
  assert.deepEqual(fragmentOf(win), { view: 'cpk', portfolio: 'MP', family: 'iMac' });
});

check('a key neither writer owns is carried through, not dropped', () => {
  const win = makeWindow(`${APP_ORIGIN}#note=shared-with-qa`);
  const api = loadDeepLinks(win);

  api.writeDeepLinkHash({ portfolio: 'NPI', cpkBand: 'orange' });
  api.writeDeepLinkHash({ cpkBand: '' });

  assert.equal(fragmentOf(win).note, 'shared-with-qa');
  assert.equal(fragmentOf(win).portfolio, 'NPI');
  assert.equal(fragmentOf(win).cpkBand, undefined);
});

check('clearing every key removes the fragment instead of leaving a bare #', () => {
  const win = makeWindow(`${APP_ORIGIN}#view=cpk&portfolio=NPI&cpkBand=green`);
  const api = loadDeepLinks(win);

  api.writeDeepLinkHash({ view: '', portfolio: 'ALL', cpkBand: undefined });

  assert.equal(win.location.hash, '');
  assert.equal(win.href, APP_ORIGIN);
});

check('the query string and path are untouched; the scope lives in the fragment', () => {
  const win = makeWindow(`${APP_ORIGIN}?v=2`);
  const api = loadDeepLinks(win);

  api.writeDeepLinkHash({ portfolio: 'NPI', from: '2026-02-01' });

  assert.equal(win.location.search, '?v=2');
  assert.equal(win.location.pathname, '/macros/s/AKfycbdeep/exec');
  assert.equal(fragmentOf(win).portfolio, 'NPI');
});

check('a frame that refuses history writes still reads its hash', () => {
  const win = makeWindow(`${APP_ORIGIN}#portfolio=NPI&cpkTab=specs`, { history: false });
  const api = loadDeepLinks(win);

  assert.equal(reachable(api, 'portfolio', api.DEEP_LINK_PORTFOLIOS, 'ALL'), 'NPI');
  assert.doesNotThrow(() => api.writeDeepLinkHash({ portfolio: 'MP' }));
  assert.equal(api.DEEP_LINK.portfolio, 'NPI', 'a refused write must not change what was read');
});

console.log(`\n${checks} checks passed`);
