#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
python3 server.py &
SERVER_PID=$!
sleep 2
if command -v open >/dev/null 2>&1; then open "http://127.0.0.1:4173"; fi
if command -v xdg-open >/dev/null 2>&1; then xdg-open "http://127.0.0.1:4173"; fi
wait "$SERVER_PID"
