#!/usr/bin/env bash
set -euo pipefail

# Keep this S3-compatible test stub and its object data outside the checkout.
STUB_ROOT="${S3_STUB_ROOT:-/tmp/commerce-s3-stub}"
S3RVER="$STUB_ROOT/node_modules/.bin/s3rver"

mkdir -p "$STUB_ROOT"
if [[ ! -f "$STUB_ROOT/package.json" ]]; then
  (cd "$STUB_ROOT" && npm init -y >/dev/null)
fi
if [[ ! -x "$S3RVER" ]]; then
  (cd "$STUB_ROOT" && npm install --no-audit --no-fund s3rver@3.7.1)
fi

exec "$S3RVER" \
  --directory "${S3_STUB_DATA_DIR:-$STUB_ROOT/data}" \
  --address "${S3_STUB_HOST:-127.0.0.1}" \
  --port "${S3_STUB_PORT:-9002}" \
  --no-vhost-buckets \
  --silent
