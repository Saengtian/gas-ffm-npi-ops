#!/usr/bin/env bash
# Deploy the committed build to Apps Script.
#
# Refuses a dirty tree, rebuilds from a clean `git archive HEAD`, asserts the
# rebuilt Bundle.html matches the committed one byte-for-byte, pushes, creates a
# version, deploys to the existing deployment with the build digest in the
# description, then pulls the project back and verifies what Apps Script holds.
#
# Usage:  bash tools/deploy.sh [description]
set -euo pipefail

# Clean up temp dirs on exit.
cleanup() {
  if [ -d "$ROOT/.tmp-deploy/node_modules" ] && command -v powershell.exe >/dev/null 2>&1; then
    powershell.exe -NoProfile -Command "[System.IO.Directory]::Delete('$ROOT/.tmp-deploy/node_modules')" 2>/dev/null || true
  fi
  rm -rf "$ROOT/.tmp-deploy" "$ROOT/.tmp-verify"
}
trap cleanup EXIT

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

DEPLOY_ID="AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA"
HEAD_DEPLOY_ID="AKfycbwfobaGEpywTzpxuhTtgoY2mojz2K_WwwPu2dFlvoXH"
DESCRIPTION="${1:-Deployed from committed build}"

# 1. Refuse a dirty tree.
if ! git diff --quiet HEAD || [ -n "$(git status --porcelain)" ]; then
  echo "ERROR: working tree is dirty. Commit or stash first." >&2
  git status --short >&2
  exit 1
fi
echo "✓ working tree clean"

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
UNEXPECTED_DEPLOYMENTS=""
while IFS= read -r line; do
  case "$line" in
    "- "*)
      id="${line#- }"
      id="${id%% *}"
      [ -z "$id" ] && continue
      [ "$id" = "$DEPLOY_ID" ] && continue
      [ "$id" = "$HEAD_DEPLOY_ID" ] && continue
      UNEXPECTED_DEPLOYMENTS="${UNEXPECTED_DEPLOYMENTS} ${id}"
      ;;
  esac
done <<< "$DEPLOYMENTS_PREFLIGHT"
if [ -n "$UNEXPECTED_DEPLOYMENTS" ]; then
  echo "ERROR: unexpected deployments present:${UNEXPECTED_DEPLOYMENTS}" >&2
  echo "       Prune them (tools/deploy.sh pruning step) before deploying." >&2
  exit 1
fi
echo "✓ deployment list contains only @HEAD and the live deployment"

# 2. Build from a clean git archive of HEAD.
rm -rf .tmp-deploy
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
  cd "$ROOT"
  rm -rf .tmp-deploy
  exit 1
fi
echo "✓ build digest: $DIGEST"

# Assert rebuilt Bundle.html matches committed Bundle.html byte-for-byte.
if ! cmp -s Bundle.html <(git -C "$ROOT" show "HEAD:Bundle.html"); then
  echo "ERROR: rebuilt Bundle.html does not match committed Bundle.html (drift)" >&2
  cd "$ROOT"
  rm -rf .tmp-deploy
  exit 1
fi
echo "✓ rebuilt Bundle.html matches committed"

# 4. Push.
clasp push -f
echo "✓ pushed"

# Create version and deploy with digest in description.
FULL_DESC="$DESCRIPTION — Build $DIGEST"
clasp version "$FULL_DESC"
clasp deploy --deploymentId "$DEPLOY_ID" --description "$FULL_DESC"
echo "✓ deployed"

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
      echo "  undeploying $id"
      clasp undeploy "$id" 2>&1 || echo "  warning: could not undeploy $id" >&2
      ;;
  esac
done
echo "✓ pruning done"

cd "$ROOT"

# 5. Pull back and verify what Apps Script holds.
rm -rf .tmp-verify
mkdir -p .tmp-verify
cd .tmp-verify
# Copy .clasp.json so clasp knows which project to pull.
cp "$ROOT/.clasp.json" .
clasp pull
# Verify the pulled Bundle.html matches what we deployed.
if ! cmp -s Bundle.html "$ROOT/Bundle.html"; then
  echo "ERROR: pulled Bundle.html does not match deployed Bundle.html" >&2
  cd "$ROOT"
  rm -rf .tmp-deploy .tmp-verify
  exit 1
fi
echo "✓ pulled project matches deployed Bundle.html"
cd "$ROOT"

# 6. Clean up.
rm -rf .tmp-deploy .tmp-verify
# Remove junction/symlink safely.
echo "✓ deploy complete — Build $DIGEST"
