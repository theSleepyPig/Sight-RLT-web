#!/usr/bin/env bash
set -euo pipefail
site_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
port="${1:-8765}"
echo "Local preview: http://127.0.0.1:${port}/"
echo "Serving only ${site_dir}; loopback access only. Ctrl+C stops the preview."
exec python "$site_dir/preview.py" --port "$port" --no-browser
