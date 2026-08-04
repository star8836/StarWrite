#!/usr/bin/env bash
set -euo pipefail

ARCHIVE="${1:-/mnt/c/Users/stoge/Documents/Codex/2026-07-23/new-chat/outputs/starwrite-cloud-20260724.tar.gz}"
CHECK_DIR="/tmp/starwrite-cloud-check"

[[ "$CHECK_DIR" == "/tmp/starwrite-cloud-check" ]]
rm -rf "$CHECK_DIR"
mkdir -p "$CHECK_DIR"
tar -xzf "$ARCHIVE" -C "$CHECK_DIR"

test -s "$CHECK_DIR/frontend/server.js"
test -s "$CHECK_DIR/backend/blog-api.jar"
test -s "$CHECK_DIR/deploy/starwrite.nginx.conf"
test -s "$CHECK_DIR/deploy/starwrite.env.example"
if find "$CHECK_DIR" \( -name "local.env.bat" -o -name ".env.local" -o -name "blog_platform.sql" \) |
  grep -q .; then
  echo "Release contains a local secret or database file" >&2
  exit 1
fi
bash "$CHECK_DIR/deploy/security-preflight.sh" "$CHECK_DIR"

echo "Archive entrypoints:"
ls -lh "$CHECK_DIR/frontend/server.js" "$CHECK_DIR/backend/blog-api.jar"
echo "Native modules:"
while IFS= read -r module; do
  file "$module"
done < <(find "$CHECK_DIR/frontend" -name "*.node" -type f | sort)
if grep -R -F ":8080/api/v1" "$CHECK_DIR/frontend/.next/static" >/dev/null 2>&1; then
  echo "Cloud frontend still contains a direct :8080 API URL" >&2
  exit 1
fi

NODE_BIN="${NODE_BIN:-$HOME/.local/node-v24.18.0-linux-x64/bin/node}"
test -x "$NODE_BIN"
(
  cd "$CHECK_DIR/frontend"
  HOSTNAME=127.0.0.1 PORT=3100 "$NODE_BIN" server.js >/tmp/starwrite-cloud-web.log 2>&1
) &
WEB_PID=$!
trap 'kill "$WEB_PID" 2>/dev/null || true' EXIT
for _ in $(seq 1 30); do
  if curl -fsS -o /dev/null http://127.0.0.1:3100/; then
    break
  fi
  sleep 0.5
done
curl -fsS -o /dev/null http://127.0.0.1:3100/
kill "$WEB_PID" 2>/dev/null || true
wait "$WEB_PID" 2>/dev/null || true
trap - EXIT
echo "LINUX_FRONTEND_RUNTIME_OK"
echo "RELEASE_CONTENT_OK"
