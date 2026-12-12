#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if ! command -v code >/dev/null 2>&1; then
  echo "error: VS Code CLI 'code' not found in PATH" >&2
  exit 1
fi

VSIX="$(ls -1t "$ROOT"/Rust-GHAC-*.vsix 2>/dev/null | head -n 1 || true)"
if [ -z "$VSIX" ]; then
  echo "No VSIX found; packaging first..."
  bash "$ROOT/scripts/package-vsix.sh"
  VSIX="$(ls -1t "$ROOT"/Rust-GHAC-*.vsix | head -n 1)"
fi

echo "Installing $VSIX ..."
code --install-extension "$VSIX" --force

echo
echo "Installed extension:"
code --list-extensions --show-versions | grep -i 'rust-ghac' || true
