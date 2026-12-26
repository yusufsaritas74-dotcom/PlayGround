#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"

PORT="${PORT:-3000}"
[[ "$PORT" =~ ^[0-9]+$ ]] && (( PORT > 0 && PORT < 65536 )) || { echo "PORT must be between 1 and 65535." >&2; exit 1; }
export PORT

# The project is a dependency-free static site; npm install validates/resolves its package manifest.
/usr/bin/time -p npm install --no-audit --no-fund

# This project's source files are already its static deployment output; no bundler is required.
if [[ ! -f "$PROJECT_DIR/index.html" ]]; then
  echo "Missing static entry point: $PROJECT_DIR/index.html" >&2
  exit 1
fi

WEB_DIR="${OPENCODE_WEB_DIR:?OPENCODE_WEB_DIR is required for deployment metadata}"
/usr/bin/time -p mkdir -p "$WEB_DIR"
PROJECT_DIR="$PROJECT_DIR" /usr/bin/time -p node --input-type=module -e '
  import { writeFileSync, renameSync } from "node:fs";
  import { resolve, join } from "node:path";
  const project = resolve(process.env.PROJECT_DIR);
  const directory = resolve(project);
  const target = join(process.env.OPENCODE_WEB_DIR, "deployment-output.json");
  const temporary = `${target}.${process.pid}.tmp`;
  writeFileSync(temporary, JSON.stringify({ project, directory }));
  renameSync(temporary, target);
'

# Keep the static server in the foreground for the controller's tmux lifecycle.
exec /usr/bin/time -p node "$PROJECT_DIR/server.mjs"
