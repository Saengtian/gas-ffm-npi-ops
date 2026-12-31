#!/usr/bin/env bash
# Deploy the committed build to Apps Script.
#
# Refuses a dirty tree, checks docs/deployment.md agrees with the live
# deployment, rebuilds from a clean `git archive HEAD`, asserts the rebuilt
# Bundle.html matches the committed one byte-for-byte, pushes, creates a
# version, deploys to the existing deployment with the build digest in the
# description, checks the live web app URL answers and rolls back to the
# previous version if it does not, pulls the project back and verifies what
# Apps Script holds, then writes the live version, build and date into
# docs/deployment.md.
#
# --rollback <version> puts an earlier version back on the live deployment
# instead of deploying a new build. It reads that version's build digest from
# `clasp versions`, redeploys it, checks the live URL answers and updates
# docs/deployment.md.
#
# Usage:  bash tools/deploy.sh [--dry-run] [description]
#         bash tools/deploy.sh [--dry-run] --rollback <version>
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# Clean up temp dirs on exit. This is the only removal path: every early exit
# leaves the temp trees to the trap, so no step can skip or repeat cleanup.
cleanup() {
  if [ -d "$ROOT/.tmp-deploy/node_modules" ] && command -v powershell.exe >/dev/null 2>&1; then
    powershell.exe -NoProfile -Command "[System.IO.Directory]::Delete('$ROOT/.tmp-deploy/node_modules')" 2>/dev/null || true
  fi
  rm -rf "$ROOT/.tmp-deploy" "$ROOT/.tmp-verify"
}
trap cleanup EXIT
# Clear leftovers from a run that died before its trap could fire.
cleanup

DRY_RUN=0
ROLLBACK_VERSION=""
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    --rollback)
      if [ -z "${2:-}" ]; then
        echo "ERROR: --rollback needs a version number." >&2
        exit 1
      fi
      ROLLBACK_VERSION="$2"
      shift 2
      ;;
    *)
      break
      ;;
  esac
done
if [ -n "$ROLLBACK_VERSION" ] && ! printf '%s' "$ROLLBACK_VERSION" | grep -Eq '^[0-9]+$'; then
  echo "ERROR: --rollback needs a numeric version, got: $ROLLBACK_VERSION" >&2
  exit 1
fi

DEPLOY_ID="AKfycbxVcU94Ld55YkUVtx7DKpastwl0opPgE4cp3puP1WoSAs3_X3Ore_q37ymwuigVWaRQYA"
HEAD_DEPLOY_ID="AKfycbwfobaGEpywTzpxuhTtgoY2mojz2K_WwwPu2dFlvoXH"
WEB_APP_URL="https://script.google.com/a/macros/minebea.co.th/s/$DEPLOY_ID/exec"
DESCRIPTION="${1:-Deployed from committed build}"

# The live deployment's "<version> <build>" from the `clasp deployments` output.
live_version_build() {
  printf '%s\n' "$1" | tr -d '\r' | sed -n "s/^- $DEPLOY_ID @\([0-9][0-9]*\) .*Build \([0-9a-f][0-9a-f]*\).*/\1 \2/p" | head -n 1
}

# Quick post-deploy check: the live URL must answer. A direct 200 is fine; a
# 302 to the Google sign-in page is also fine when it carries this deployment
# ID (the app needs a sign-in). A 404, 5xx, network error or other redirect is
# not. Prints the reason and returns 1 when the check fails.
check_live_url() {
  local url="$1"
  local result code location
  if ! result="$(curl -sS -o /dev/null --max-time 20 -w '%{http_code} %{redirect_url}' "$url" 2>&1)"; then
    echo "could not reach $url: $result" >&2
    return 1
  fi
  code="${result%% *}"
  location="${result#* }"
  case "$code" in
    200)
      return 0
      ;;
    302)
      if printf '%s' "$location" | grep -q 'accounts\.google\.com\|/ServiceLogin' &&
        printf '%s' "$location" | grep -qF "$DEPLOY_ID"; then
        return 0
      fi
      echo "unexpected redirect from $url: $location" >&2
      return 1
      ;;
    *)
      echo "HTTP $code from $url" >&2
      return 1
      ;;
  esac
}

# Run the live URL check; on failure print the caller's clear error and return 1.
require_live_url() {
  echo "Checking live web app URL..."
  if ! check_live_url "$WEB_APP_URL"; then
    echo "$1" >&2
    return 1
  fi
  echo "✓ live web app URL answers"
}

# Put a known version back on the live deployment with its build digest in the description.
deploy_previous() {
  clasp deploy --deploymentId "$DEPLOY_ID" --versionNumber "$1" --description "Rollback to @$1 — Build $2"
}

# The version and build recorded in docs/deployment.md.
doc_version_of() {
  sed -n 's/^| Version | `@\([0-9][0-9]*\)`.*/\1/p' "$ROOT/docs/deployment.md" 2>/dev/null | head -n 1 || true
}
doc_build_of() {
  sed -n 's/^| Version | .*build `\([0-9a-f][0-9a-f]*\)`.*/\1/p' "$ROOT/docs/deployment.md" 2>/dev/null | head -n 1 || true
}
doc_deploy_id_of() {
  sed -n 's/^| Deployment ID | `\([^`]*\)`.*/\1/p' "$ROOT/docs/deployment.md" 2>/dev/null | head -n 1 || true
}

# Rewrite the Version row in docs/deployment.md with the live version, build and date.
write_deployment_doc() {
  node -e '
const fs = require("fs");
const [file, version, build, day] = process.argv.slice(1);
const original = fs.readFileSync(file, "utf8");
const eol = original.includes("\r\n") ? "\r\n" : "\n";
const lines = original.split(/\r?\n/);
const index = lines.findIndex((line) => /^\| Version \|/.test(line));
if (index === -1) {
  console.error("ERROR: docs/deployment.md has no Version row");
  process.exit(1);
}
lines[index] = "| Version | `@" + version + "` (as of " + day + ", build `" + build + "`) |";
fs.writeFileSync(file, lines.join(eol));
' "$ROOT/docs/deployment.md" "$1" "$2" "$3"
}

# Write the version, build and date into docs/deployment.md and confirm it took.
write_and_check_doc() {
  local version="$1" build="$2" day
  day="$(date +%F)"
  write_deployment_doc "$version" "$build" "$day"
  if [ "$(doc_version_of)" != "$version" ] || [ "$(doc_build_of)" != "$build" ]; then
    echo "ERROR: docs/deployment.md did not update to @$version (build $build)." >&2
    return 1
  fi
  echo "✓ docs/deployment.md updated to @$version (build $build, $day)"
}

# 1. Refuse tracked changes (untracked scratch files are ignored).
if ! git diff --quiet HEAD; then
  echo "ERROR: tracked files are modified. Commit or stash first." >&2
  git status --short >&2
  exit 1
fi
echo "✓ tracked tree clean"

# 1.05. Rollback mode: put one earlier version back on the live deployment.
if [ -n "$ROLLBACK_VERSION" ]; then
  echo "Rolling back the live deployment to @$ROLLBACK_VERSION..."
  VERSIONS_LIST="$(clasp versions 2>&1)" || {
    echo "ERROR: 'clasp versions' failed" >&2
    echo "$VERSIONS_LIST" >&2
    exit 1
  }
  TARGET_DESC="$(printf '%s\n' "$VERSIONS_LIST" | tr -d '\r' | sed -n "s/^$ROLLBACK_VERSION - //p" | head -n 1)"
  if [ -z "$TARGET_DESC" ]; then
    echo "ERROR: version @$ROLLBACK_VERSION not found in clasp versions." >&2
    exit 1
  fi
  TARGET_BUILD="$(printf '%s' "$TARGET_DESC" | sed -n 's/.*Build \([0-9a-f][0-9a-f]*\).*/\1/p' | head -n 1)"
  if [ -z "$TARGET_BUILD" ]; then
    echo "ERROR: version @$ROLLBACK_VERSION has no Build digest in its description: $TARGET_DESC" >&2
    exit 1
  fi
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "DRY RUN: would roll back the live deployment to @$ROLLBACK_VERSION (build $TARGET_BUILD)"
    echo "✓ dry run complete — rollback to @$ROLLBACK_VERSION not applied"
    exit 0
  fi
  deploy_previous "$ROLLBACK_VERSION" "$TARGET_BUILD" || exit 1
  echo "✓ deployed @$ROLLBACK_VERSION to the live deployment"
  DEPLOYMENTS_AFTER="$(clasp deployments 2>&1)" || {
    echo "ERROR: 'clasp deployments' failed after rollback." >&2
    echo "$DEPLOYMENTS_AFTER" >&2
    exit 1
  }
  AFTER_INFO="$(live_version_build "$DEPLOYMENTS_AFTER")"
  AFTER_VERSION="${AFTER_INFO%% *}"
  AFTER_BUILD="${AFTER_INFO#* }"
  if [ "$AFTER_VERSION" != "$ROLLBACK_VERSION" ] || [ "$AFTER_BUILD" != "$TARGET_BUILD" ]; then
    echo "ERROR: live deployment reports @$AFTER_VERSION (build $AFTER_BUILD), expected @$ROLLBACK_VERSION (build $TARGET_BUILD)." >&2
    exit 1
  fi
  require_live_url "ERROR: live web app check failed after rollback to @$ROLLBACK_VERSION." || exit 1
  write_and_check_doc "$ROLLBACK_VERSION" "$TARGET_BUILD" || exit 1
  echo "✓ rollback complete — @$ROLLBACK_VERSION (Build $TARGET_BUILD)"
  exit 0
fi

# 1.1. Fast pre-deploy checks: bundle, preview and docs drift, language tables,
# hardcoded English and the deployment IDs. A failure stops before any clasp call.
CHECK_FILES=(
  "clasp target and deployment version|tools/predeploy-check.mjs"
  "bundle drift|tools/test-bundle-drift.mjs"
  "preview drift|tools/test-local-preview-drift.mjs"
  "docs drift|tools/test-docs-drift.mjs"
  "language tables|tools/test-language-tables.mjs"
  "hardcoded English scan|tools/test-hardcoded-english.mjs"
  "retired deployment ID|tools/test-no-retired-deployment-id.mjs"
  "live deployment ID|tools/test-production-backend-config.mjs"
)
echo "Running pre-deploy checks..."
for entry in "${CHECK_FILES[@]}"; do
  label="${entry%%|*}"
  script="${entry#*|}"
  if ! CHECK_OUTPUT="$(node "$script" 2>&1)"; then
    echo "ERROR: pre-deploy check failed — $label ($script)" >&2
    if [ -n "$CHECK_OUTPUT" ]; then
      printf '%s\n' "$CHECK_OUTPUT" >&2
    fi
    exit 1
  fi
  echo "✓ $label check passed"
done

# 1.5. Refuse to deploy unless clasp shows only @HEAD and the live deployment.
# A stale or unknown deployment means the project is not in the expected state;
# prune it first (see the pruning step below) before attempting a deploy.
echo "Checking deployment list..."
DEPLOYMENTS_PREFLIGHT="$(clasp deployments 2>&1)" || {
  echo "ERROR: 'clasp deployments' failed" >&2
  echo "$DEPLOYMENTS_PREFLIGHT" >&2
  exit 1
}
echo "$DEPLOYMENTS_PREFLIGHT"
UNEXPECTED=0
UNEXPECTED_IDS=""
while IFS= read -r line; do
  case "$line" in
    "- "*)
      id="${line#- }"
      id="${id%% *}"
      [ -z "$id" ] && continue
      [ "$id" = "$DEPLOY_ID" ] && continue
      [ "$id" = "$HEAD_DEPLOY_ID" ] && continue
      echo "  unexpected deployment: $id" >&2
      UNEXPECTED=1
      UNEXPECTED_IDS="$UNEXPECTED_IDS $id"
      ;;
  esac
done <<< "$DEPLOYMENTS_PREFLIGHT"
if [ "$UNEXPECTED" -ne 0 ]; then
  echo "ERROR: extra deployments exist beyond @HEAD and the live deployment." >&2
  echo "Remove them before deploying:" >&2
  for id in $UNEXPECTED_IDS; do
    echo "  clasp undeploy $id" >&2
  done
  exit 1
fi
echo "✓ deployment list contains only @HEAD and the live deployment"

# 1.6. Fail when docs/deployment.md disagrees with the live deployment.
LIVE_INFO="$(live_version_build "$DEPLOYMENTS_PREFLIGHT")"
LIVE_VERSION="${LIVE_INFO%% *}"
LIVE_BUILD="${LIVE_INFO#* }"
DOC_DEPLOY_ID="$(doc_deploy_id_of)"
DOC_VERSION="$(doc_version_of)"
DOC_BUILD="$(doc_build_of)"
if [ -z "$LIVE_VERSION" ] || [ -z "$LIVE_BUILD" ]; then
  echo "ERROR: could not read the live deployment version and build from clasp deployments." >&2
  exit 1
fi
if [ -z "$DOC_DEPLOY_ID" ] || [ -z "$DOC_VERSION" ] || [ -z "$DOC_BUILD" ]; then
  echo "ERROR: docs/deployment.md must have a Deployment ID row and a Version row with a version and build." >&2
  exit 1
fi
if [ "$DOC_DEPLOY_ID" != "$DEPLOY_ID" ] || [ "$DOC_VERSION" != "$LIVE_VERSION" ] || [ "$DOC_BUILD" != "$LIVE_BUILD" ]; then
  echo "ERROR: docs/deployment.md says deployment $DOC_DEPLOY_ID at @$DOC_VERSION (build $DOC_BUILD), but the live deployment is $DEPLOY_ID at @$LIVE_VERSION (build $LIVE_BUILD)." >&2
  echo "Update docs/deployment.md and commit it before deploying." >&2
  exit 1
fi
echo "✓ docs/deployment.md matches live deployment (@$LIVE_VERSION, build $LIVE_BUILD)"

# 1.7. Check the Google login scopes, then run the Sheet copy test before a real
# production deploy. The scope check stops the deploy before any copy starts
# when the Sheets or Drive scope is missing. The copy test copies the live
# Sheet, writes only to the copy, and deletes the copy. Both are skipped in a
# dry run and in throwaway test projects that do not point at the production script.
LIVE_SHEET_TEST_SCRIPT_ID="1P6bU0XMzVJUglNiq5CmfUgiIQ7qQizjYlDhmiFcKH41jAreRiB1dYMME"
if [ "$DRY_RUN" -ne 1 ] && [ -f tools/sheet-copy-test.mjs ] &&
  node -e 'const c=require("./.clasp.json"); process.exit(c.scriptId === process.argv[1] ? 0 : 1)' "$LIVE_SHEET_TEST_SCRIPT_ID"; then
  echo "Checking Google login scopes..."
  if ! SCOPE_CHECK_OUTPUT="$(node tools/check-google-scopes.mjs 2>&1)"; then
    echo "ERROR: pre-deploy Google scope check failed." >&2
    printf '%s\n' "$SCOPE_CHECK_OUTPUT" >&2
    exit 1
  fi
  printf '%s\n' "$SCOPE_CHECK_OUTPUT"
  echo "✓ Google login scope check passed"
  echo "Running Sheet copy test..."
  if ! LIVE_SHEET_TEST_OUTPUT="$(node tools/sheet-copy-test.mjs 2>&1)"; then
    echo "ERROR: pre-deploy Sheet copy test failed." >&2
    printf '%s\n' "$LIVE_SHEET_TEST_OUTPUT" >&2
    exit 1
  fi
  printf '%s\n' "$LIVE_SHEET_TEST_OUTPUT"
  echo "✓ Sheet copy test passed"
fi

# 2. Build from a clean git archive of HEAD.
mkdir -p .tmp-deploy
git archive HEAD | tar -x -C .tmp-deploy
echo "✓ git archive extracted"

# Junction node_modules (Windows) or symlink (POSIX).
if [ -d "node_modules" ]; then
  if [ ! -e ".tmp-deploy/node_modules" ]; then
    if command -v powershell.exe >/dev/null 2>&1; then
      powershell.exe -NoProfile -Command "New-Item -ItemType Junction -Path '.tmp-deploy\\node_modules' -Target 'node_modules'" >/dev/null
    else
      ln -s "$ROOT/node_modules" .tmp-deploy/node_modules
    fi
  fi
fi

# 3. Build and capture the digest.
cd .tmp-deploy
BUILD_OUTPUT="$(node tools/build.mjs 2>&1)"
echo "$BUILD_OUTPUT"
DIGEST="$(echo "$BUILD_OUTPUT" | grep -oP 'build \K[0-9a-f]+' || true)"
if [ -z "$DIGEST" ]; then
  echo "ERROR: could not extract build digest from build output" >&2
  exit 1
fi
echo "✓ build digest: $DIGEST"

# Assert rebuilt Bundle.html matches committed Bundle.html byte-for-byte.
if ! cmp -s Bundle.html <(git -C "$ROOT" show "HEAD:Bundle.html"); then
  echo "ERROR: rebuilt Bundle.html does not match committed Bundle.html (drift)" >&2
  exit 1
fi
echo "✓ rebuilt Bundle.html matches committed"

# 4. Push (skipped in dry run).
if [ "$DRY_RUN" -eq 1 ]; then
  echo "DRY RUN: skipping push, version, and deploy"
else
  clasp push -f
  echo "✓ pushed"

  # Create version and deploy with digest in description.
  FULL_DESC="$DESCRIPTION — Build $DIGEST"
  clasp version "$FULL_DESC"
  clasp deploy --deploymentId "$DEPLOY_ID" --description "$FULL_DESC"
  echo "✓ deployed"

  # Check the live URL answers; if it does not, put the previous version back.
  if ! require_live_url "ERROR: live web app check failed — rolling back to @$LIVE_VERSION."; then
    if deploy_previous "$LIVE_VERSION" "$LIVE_BUILD"; then
      echo "✓ rolled back to @$LIVE_VERSION"
    else
      echo "ERROR: rollback to @$LIVE_VERSION failed — deployment $DEPLOY_ID may still serve build $DIGEST." >&2
    fi
    exit 1
  fi
fi

# Prune stale version-pinned deployments so the list cannot fill up again.
# Keep the pinned live deployment and the platform-owned @HEAD deployment,
# which the API refuses to delete. Best-effort: a failed undeploy is reported,
# not fatal, so a single stuck deployment cannot abort a good deploy.
echo "Pruning stale deployments..."
# Capture first so a failure of `clasp deployments` cannot abort the script.
DEPLOYMENTS_LIST="$(clasp deployments 2>/dev/null || true)"
echo "$DEPLOYMENTS_LIST" | while IFS= read -r line; do
  case "$line" in
    "- "*)
      id="${line#- }"
      id="${id%% *}"
      [ -z "$id" ] && continue
      [ "$id" = "$DEPLOY_ID" ] && continue
      case "$line" in *"@HEAD"*) continue ;; esac
      if [ "$DRY_RUN" -eq 1 ]; then
        echo "  would undeploy $id"
      else
        echo "  undeploying $id"
        clasp undeploy "$id" 2>&1 || echo "  warning: could not undeploy $id" >&2
      fi
      ;;
  esac
done
echo "✓ pruning done"

cd "$ROOT"

if [ "$DRY_RUN" -eq 1 ]; then
  echo "DRY RUN: skipping pull, verify and docs update"
  echo "✓ dry run complete — Build $DIGEST"
  exit 0
fi

# 5. Pull back and verify what Apps Script holds.
mkdir -p .tmp-verify
cd .tmp-verify
# Copy .clasp.json so clasp knows which project to pull.
cp "$ROOT/.clasp.json" .
clasp pull
# Verify the pulled Bundle.html matches what we deployed.
if ! cmp -s Bundle.html "$ROOT/Bundle.html"; then
  echo "ERROR: pulled Bundle.html does not match deployed Bundle.html" >&2
  exit 1
fi
echo "✓ pulled project matches deployed Bundle.html"
cd "$ROOT"

# 6. Record the deployed version, build and date in docs/deployment.md.
FINAL_DEPLOYMENTS="$(clasp deployments 2>&1)" || {
  echo "ERROR: 'clasp deployments' failed after deploy." >&2
  exit 1
}
FINAL_INFO="$(live_version_build "$FINAL_DEPLOYMENTS")"
NEW_VERSION="${FINAL_INFO%% *}"
FINAL_BUILD="${FINAL_INFO#* }"
if [ -z "$NEW_VERSION" ] || [ "$FINAL_BUILD" != "$DIGEST" ]; then
  echo "ERROR: could not confirm the live deployment version and build after deploy." >&2
  exit 1
fi
write_and_check_doc "$NEW_VERSION" "$DIGEST" || exit 1

# 7. Temp trees are removed by the EXIT trap; nothing to do here.
echo "✓ deploy complete — Build $DIGEST"
