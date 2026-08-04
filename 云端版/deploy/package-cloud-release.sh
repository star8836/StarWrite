#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="${PROJECT_ROOT:-/mnt/c/Users/stoge/Desktop/StarWrite版本6}"
OUTPUT_ROOT="${OUTPUT_ROOT:-/mnt/c/Users/stoge/Documents/Codex/2026-07-27/1-2-2/outputs}"
FRONTEND_ARCHIVE="${FRONTEND_ARCHIVE:-$OUTPUT_ROOT/starwrite-frontend-linux-x64-20260727.tar.gz}"
OUTPUT_FILE="${OUTPUT_FILE:-$OUTPUT_ROOT/starwrite-cloud-20260727-media-fix.tar.gz}"
STAGE_DIR="/tmp/starwrite-cloud-release"

[[ "$STAGE_DIR" == "/tmp/starwrite-cloud-release" ]]
rm -rf "$STAGE_DIR"
mkdir -p "$STAGE_DIR/backend" "$STAGE_DIR/frontend" "$STAGE_DIR/deploy" "$OUTPUT_ROOT"

cp "$PROJECT_ROOT/backend/blog-api/target/blog-api-1.0.0.jar" "$STAGE_DIR/backend/blog-api.jar"
tar -xzf "$FRONTEND_ARCHIVE" -C "$STAGE_DIR/frontend"
cp "$PROJECT_ROOT/deploy/starwrite-api.service" "$STAGE_DIR/deploy/"
cp "$PROJECT_ROOT/deploy/starwrite-web.service" "$STAGE_DIR/deploy/"
cp "$PROJECT_ROOT/deploy/starwrite.env.example" "$STAGE_DIR/deploy/"
cp "$PROJECT_ROOT/deploy/starwrite.baota.env.example" "$STAGE_DIR/deploy/"
cp "$PROJECT_ROOT/deploy/starwrite.nginx.conf" "$STAGE_DIR/deploy/"
cp "$PROJECT_ROOT/deploy/starwrite.baota.proxy.conf" "$STAGE_DIR/deploy/"
cp "$PROJECT_ROOT/deploy/security-preflight.sh" "$STAGE_DIR/deploy/"
cp "$PROJECT_ROOT/deploy/DEPLOY_NOTES.txt" "$STAGE_DIR/deploy/"

bash "$PROJECT_ROOT/deploy/security-preflight.sh" "$STAGE_DIR"
tar -C "$STAGE_DIR" -czf "$OUTPUT_FILE" .
echo "CLOUD_RELEASE_PACKAGE_OK"
du -h "$OUTPUT_FILE"
sha256sum "$OUTPUT_FILE"
