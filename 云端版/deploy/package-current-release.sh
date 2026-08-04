#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="${PROJECT_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
FRONTEND_ARCHIVE="${FRONTEND_ARCHIVE:-$PROJECT_ROOT/deploy-out/starwrite-frontend-linux-x64-20260802.tar.gz}"
OUTPUT_FILE="${OUTPUT_FILE:-$PROJECT_ROOT/deploy-out/starwrite-cloud-20260802.tar.gz}"
NODE_BIN="${NODE_BIN:-$HOME/.local/node-v24.18.0-linux-x64/bin/node}"
STAGE_DIR="/tmp/starwrite-cloud-release-final"
WEB_LOG="/tmp/starwrite-release-web.log"

[[ "$STAGE_DIR" == "/tmp/starwrite-cloud-release-final" ]]
rm -rf "$STAGE_DIR"
mkdir -p "$STAGE_DIR/backend" "$STAGE_DIR/frontend" "$STAGE_DIR/deploy" "$(dirname "$OUTPUT_FILE")"

cp "$PROJECT_ROOT/backend/blog-api/target/blog-api-1.0.0.jar" "$STAGE_DIR/backend/blog-api.jar"
tar -xzf "$FRONTEND_ARCHIVE" -C "$STAGE_DIR/frontend"
cp \
  "$PROJECT_ROOT/deploy/starwrite-api.service" \
  "$PROJECT_ROOT/deploy/starwrite-web.service" \
  "$PROJECT_ROOT/deploy/starwrite.env.example" \
  "$PROJECT_ROOT/deploy/starwrite.baota.env.example" \
  "$PROJECT_ROOT/deploy/starwrite.nginx.conf" \
  "$PROJECT_ROOT/deploy/starwrite.baota.proxy.conf" \
  "$PROJECT_ROOT/deploy/security-preflight.sh" \
  "$PROJECT_ROOT/deploy/DEPLOY_NOTES.txt" \
  "$STAGE_DIR/deploy/"

if find "$STAGE_DIR" -type f \( \
    -name "local.env.bat" -o -name ".env.local" -o -name "*.sql" -o \
    -name "*.dump" -o -name "*.log" -o -name "*.key" -o -name "*.pem" \
  \) -print -quit | grep -q .; then
  echo "Release contains a local secret, log, certificate key, or database export" >&2
  exit 1
fi

if find "$STAGE_DIR" -type d \( -name "uploads" -o -name "logs" \) -print -quit | grep -q .; then
  echo "Release contains runtime uploads or logs" >&2
  exit 1
fi

test -s "$STAGE_DIR/frontend/server.js"
test -s "$STAGE_DIR/backend/blog-api.jar"
tar -C "$STAGE_DIR" -czf "$OUTPUT_FILE" .

test -x "$NODE_BIN"
(
  cd "$STAGE_DIR/frontend"
  HOSTNAME=127.0.0.1 PORT=3199 "$NODE_BIN" server.js >"$WEB_LOG" 2>&1
) &
WEB_PID=$!
trap 'kill "$WEB_PID" 2>/dev/null || true' EXIT

for _ in $(seq 1 40); do
  if curl -fsS -o /dev/null http://127.0.0.1:3199/; then
    break
  fi
  sleep 0.5
done

curl -fsS -o /dev/null http://127.0.0.1:3199/
curl -fsS -o /dev/null http://127.0.0.1:3199/manifest.webmanifest
curl -fsS -o /dev/null http://127.0.0.1:3199/sw.js
kill "$WEB_PID" 2>/dev/null || true
wait "$WEB_PID" 2>/dev/null || true
trap - EXIT

echo "RELEASE_SECURITY_SCAN_OK"
echo "LINUX_FRONTEND_RUNTIME_OK"
du -h "$OUTPUT_FILE"
sha256sum "$OUTPUT_FILE"
