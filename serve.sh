#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

PORT="${1:-8000}"
HOST="${HOST:-127.0.0.1}"

echo "Serving 习思想12天冲刺 at http://${HOST}:${PORT}"
echo "Press Ctrl+C to stop."
python3 -m http.server "${PORT}" --bind "${HOST}"
