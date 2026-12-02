#!/usr/bin/env bash
set -euo pipefail

echo "==> Initializing Git Repository..."
if [ ! -d ".git" ]; then
  git init
  git add .
  git commit -m "feat: complete production-ready commerce starter with verified verification gates"
  echo "✓ Git repository initialized and initial commit created."
else
  git add .
  git commit -m "feat: update commerce starter implementation and verification reports" || echo "Nothing new to commit."
  echo "✓ Git repository updated."
fi
