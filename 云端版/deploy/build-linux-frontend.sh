#!/usr/bin/env bash
set -euo pipefail

NODE_VERSION="${NODE_VERSION:-24.18.0}"
NODE_ROOT="$HOME/.local/node-v${NODE_VERSION}-linux-x64"
NODE_ARCHIVE="$HOME/.cache/node-v${NODE_VERSION}-linux-x64.tar.xz"
SOURCE_DIR="${SOURCE_DIR:-/mnt/c/Users/stoge/Desktop/StarWrite版本6/frontend}"
OUTPUT_FILE="${OUTPUT_FILE:-/mnt/c/Users/stoge/Documents/Codex/2026-07-23/new-chat/outputs/starwrite-frontend-linux-x64.tar.gz}"
BUILD_DIR="/tmp/starwrite-frontend-build"
PACKAGE_DIR="/tmp/starwrite-frontend-package"

if [[ ! -x "$NODE_ROOT/bin/node" ]]; then
  mkdir -p "$HOME/.cache" "$HOME/.local"
  curl -fL --retry 3 \
    "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" \
    -o "$NODE_ARCHIVE"
  tar -xJf "$NODE_ARCHIVE" -C "$HOME/.local"
fi
export PATH="$NODE_ROOT/bin:$PATH"

[[ "$BUILD_DIR" == "/tmp/starwrite-frontend-build" ]]
[[ "$PACKAGE_DIR" == "/tmp/starwrite-frontend-package" ]]
rm -rf "$BUILD_DIR" "$PACKAGE_DIR"
mkdir -p "$BUILD_DIR" "$PACKAGE_DIR" "$(dirname "$OUTPUT_FILE")"

cd "$SOURCE_DIR"
tar --exclude=node_modules --exclude=.next --exclude=.env.local --exclude="*.log" -cf - . |
  tar -xf - -C "$BUILD_DIR"

cd "$BUILD_DIR"
npm ci --no-audit --no-fund
NEXT_PUBLIC_API_URL=/api/v1 npm run build

cp -a .next/standalone/. "$PACKAGE_DIR/"
mkdir -p "$PACKAGE_DIR/.next"
cp -a .next/static "$PACKAGE_DIR/.next/static"
cp -a public "$PACKAGE_DIR/public"
tar -C "$PACKAGE_DIR" -czf "$OUTPUT_FILE" .

echo "LINUX_FRONTEND_PACKAGE_OK"
du -h "$OUTPUT_FILE"
