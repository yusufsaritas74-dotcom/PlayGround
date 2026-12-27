#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"
PORT="${PORT:-3000}"
BUILD_DIR="$PROJECT_DIR/dist"

run_timed() {
  /usr/bin/time -p "$@"
}

if [[ ! -f public/index.html ]]; then
  echo "Missing static app entrypoint: $PROJECT_DIR/public/index.html" >&2
  exit 1
fi

# This project is dependency-free static HTML, so its build is a fresh copy.
run_timed mkdir -p "$BUILD_DIR"
run_timed cp -a public/. "$BUILD_DIR/"

metadata_dir="${OPENCODE_WEB_DIR:-/home/runner/work/_temp/omgithub-web}"
run_timed mkdir -p "$metadata_dir"
run_timed python3 -c 'import json, os, sys; json.dump({"project": os.path.realpath(sys.argv[1]), "directory": os.path.realpath(sys.argv[2])}, open(sys.argv[3], "w"))' "$PROJECT_DIR" "$BUILD_DIR" "$metadata_dir/deployment-output.json"

# Keep the static server in the foreground for the controller-owned tmux session.
exec /usr/bin/time -p python3 -m http.server "$PORT" --bind 0.0.0.0 --directory "$BUILD_DIR"
