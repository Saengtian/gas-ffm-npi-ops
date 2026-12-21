#!/usr/bin/env bash
# Deploy the committed build to Apps Script.
#
# Refuses a dirty tree, checks docs/deployment.md agrees with the live
# deployment, rebuilds from a clean `git archive HEAD`, asserts the rebuilt
# Bundle.html matches the committed one byte-for-byte, pushes, creates a
# version, deploys to the existing deployment with the build digest in the
# description, pulls the project back and verifies what Apps Script holds, then
# writes the live version, build and date into docs/deployment.md.
#
# Usage:  bash tools/deploy.sh [--dry-run] [description]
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
if [ "${1:-}" = "--dry-run" ]; then
  DRY_RUN=1
  shift
fi

DEPLOY_ID="AKfycbxVcU94Ld55YkUVtx7DKpastwl0opPgE4cp3puP1WoSAs3_X3Ore_q37ymwuigVWaRQYA"
HEAD_DEPLOY_ID="AKfycbwfobaGEpywTzpxuhTtgoY2mojz2K_WwwPu2dFlvoXH"
DESCRIPTION="${1:-Deployed from committed build}"

# The live deployment line names one deployment; these read its @version and build.
live_line_of() {
  printf '%s\n' "$1" | tr -d '\r' | grep -F -- "- $DEPLOY_ID " | head -n 1 || true
}
live_version_of() {
  printf '%s\n' "$1" | tr -d '\r' | sed -n 's/^- [^ ]* @\([0-9][0-9]*\).*/\1/p' | head -n 1
}
live_build_of() {
  printf '%s\n' "$1" | tr -d '\r' | grep -oP 'Build \K[0-9a-f]+' | tail -n 1 || true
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

# 1. Refuse tracked changes (untracked scratch files are ignored).
if ! git diff --quiet HEAD; then
  echo "ERROR: tracked files are modified. Commit or stash first." >&2
  git status --short >&2
  exit 1
fi
echo "✓ tracked tree clean"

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
while IFS= read -r line; do
  case "$line" in
    "- "*)
      id="${line#- }"
      id="${id%% *}"
      [ -z "$id" ] && continue
      [ "$id" = "$DEPLOY_ID" ] && continue
      [ "$id" = "$HEAD_DEPLOY_ID" ] && continue
      echo "  unexpected: $id" >&2
      UNEXPECTED=1
      ;;
  esac
done <<< "$DEPLOYMENTS_PREFLIGHT"
if [ "$UNEXPECTED" -ne 0 ]; then
  echo "ERROR: prune unexpected deployments before deploying." >&2
  exit 1
fi
echo "✓ deployment list contains only @HEAD and the live deployment"

# 1.6. Fail when docs/deployment.md disagrees with the live deployment.
LIVE_LINE="$(live_line_of "$DEPLOYMENTS_PREFLIGHT")"
LIVE_VERSION="$(live_version_of "$LIVE_LINE")"
LIVE_BUILD="$(live_build_of "$LIVE_LINE")"
DOC_DEPLOY_ID="$(doc_deploy_id_of)"
DOC_VERSION="$(doc_version_of)"
DOC_BUILD="$(doc_build_of)"
if [ -z "$LIVE_VERSION" ] || [ -z "$LIVE_BUILD" ]; then
  echo "ERROR: could not read the live deployment version and build from clasp deployments." >&2
  exit 1
fi
if [ -z "$DOC_DEPLOY_ID" ]; then
  echo "ERROR: docs/deployment.md has no Deployment ID row." >&2
  exit 1
fi
if [ "$DOC_DEPLOY_ID" != "$DEPLOY_ID" ]; then
  echo "ERROR: docs/deployment.md names deployment $DOC_DEPLOY_ID but the live deployment is $DEPLOY_ID." >&2
  echo "Update docs/deployment.md and commit it before deploying." >&2
  exit 1
fi
if [ -z "$DOC_VERSION" ] || [ -z "$DOC_BUILD" ]; then
  echo "ERROR: docs/deployment.md has no Version row with a version and build." >&2
  exit 1
fi
if [ "$DOC_VERSION" != "$LIVE_VERSION" ] || [ "$DOC_BUILD" != "$LIVE_BUILD" ]; then
  echo "ERROR: docs/deployment.md says @$DOC_VERSION (build $DOC_BUILD) but the live deployment is @$LIVE_VERSION (build $LIVE_BUILD)." >&2
  echo "Update docs/deployment.md and commit it before deploying." >&2
  exit 1
fi
echo "✓ docs/deployment.md matches live deployment ($DEPLOY_ID, @$LIVE_VERSION, build $LIVE_BUILD)"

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
DEPLOY_DATE="$(date +%F)"
FINAL_DEPLOYMENTS="$(clasp deployments 2>&1)" || {
  echo "ERROR: 'clasp deployments' failed after deploy." >&2
  exit 1
}
FINAL_LIVE_LINE="$(live_line_of "$FINAL_DEPLOYMENTS")"
NEW_VERSION="$(live_version_of "$FINAL_LIVE_LINE")"
FINAL_BUILD="$(live_build_of "$FINAL_LIVE_LINE")"
if [ -z "$NEW_VERSION" ] || [ "$FINAL_BUILD" != "$DIGEST" ]; then
  echo "ERROR: could not confirm the live deployment version and build after deploy." >&2
  exit 1
fi
write_deployment_doc "$NEW_VERSION" "$DIGEST" "$DEPLOY_DATE"
DOC_DEPLOY_ID="$(doc_deploy_id_of)"
DOC_VERSION="$(doc_version_of)"
DOC_BUILD="$(doc_build_of)"
if [ "$DOC_DEPLOY_ID" != "$DEPLOY_ID" ] || [ "$DOC_VERSION" != "$NEW_VERSION" ] || [ "$DOC_BUILD" != "$DIGEST" ]; then
  echo "ERROR: docs/deployment.md did not record deployment $DEPLOY_ID at @$NEW_VERSION (build $DIGEST)." >&2
  exit 1
fi
echo "✓ docs/deployment.md updated to @$NEW_VERSION (build $DIGEST, $DEPLOY_DATE)"

# 7. Temp trees are removed by the EXIT trap; nothing to do here.
echo "✓ deploy complete — Build $DIGEST"
