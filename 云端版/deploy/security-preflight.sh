#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="${PROJECT_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
NGINX_CONFIG="${NGINX_CONFIG:-$PROJECT_ROOT/deploy/starwrite.nginx.conf}"
RELEASE_ROOT="${1:-}"

command -v nginx >/dev/null 2>&1 || {
  echo "nginx is required for the deployment syntax gate" >&2
  exit 1
}

NGINX_TEST_DIR="$(mktemp -d)"
trap 'rm -rf "$NGINX_TEST_DIR"' EXIT
cat >"$NGINX_TEST_DIR/nginx.conf" <<EOF
pid $NGINX_TEST_DIR/nginx.pid;
error_log stderr;
events {}
http {
    include "$NGINX_CONFIG";
}
EOF
nginx -t -c "$NGINX_TEST_DIR/nginx.conf"

if [[ -n "$RELEASE_ROOT" ]]; then
  test -d "$RELEASE_ROOT"
  if find "$RELEASE_ROOT" -type f \( \
      -name "local.env.bat" -o -name ".env.local" -o -name "*.sql" -o \
      -name "*.dump" -o -name "*.log" -o -name "*.key" -o -name "*.pem" \
    \) -print -quit | grep -q .; then
    echo "Release contains a local secret, log, certificate key, or database export" >&2
    exit 1
  fi
  if find "$RELEASE_ROOT" -type d \( -name "uploads" -o -name "logs" \) -print -quit | grep -q .; then
    echo "Release contains runtime uploads or logs" >&2
    exit 1
  fi
fi

echo "SECURITY_PREFLIGHT_OK"
