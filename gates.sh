#!/usr/bin/env bash
# Local release gates — run before every push or publish.
# (Stands in for CI while GitHub Actions is unavailable; keep green regardless.)
set -euo pipefail
cd "$(dirname "$0")"

echo "── gate 1/5: secret scan"
if grep -rInE "gho_[A-Za-z0-9]|ghp_[A-Za-z0-9]|sk-[A-Za-z0-9]{20}|AKIA[A-Z0-9]{16}|PRIVATE KEY" \
  --include="*.ts" --include="*.json" --include="*.md" --include="*.yml" \
  --exclude-dir=node_modules --exclude-dir=dist .; then
  echo "✗ potential secret found"; exit 1
fi
echo "✓ clean"

echo "── gate 2/5: typecheck"
npm run --silent typecheck

echo "── gate 3/5: tests"
npm test --silent

echo "── gate 4/5: build"
npm run --silent build

echo "── gate 5/5: pack sanity"
npm pack --dry-run 2>&1 | tail -5

echo ""
echo "ALL GATES GREEN ✓"
