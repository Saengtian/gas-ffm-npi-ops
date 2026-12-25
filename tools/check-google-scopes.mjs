/**
 * Checks that the Google login has the Sheets and Drive scopes before the
 * deploy flow starts the Sheet copy test. Exits 1 and names a missing scope.
 */
import {
  SCOPE_HELP,
  createRestClient,
  createTokenProvider,
  preflightScopes
} from './lib/sheet-copy-harness.mjs';

try {
  const rest = createRestClient({ tokenProvider: createTokenProvider(process.env) });
  preflightScopes(rest, { url: process.env.FFM_OAUTH_TOKENINFO_URL || undefined });
} catch (error) {
  console.error(`FAIL ${error && error.message ? error.message : error}`);
  if (error && error.scopeHelp) console.error(SCOPE_HELP);
  process.exitCode = 1;
}
