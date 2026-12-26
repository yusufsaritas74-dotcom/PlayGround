#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

: "${CAPTURE_URL:?Set CAPTURE_URL to the exact preview URL}"
: "${CAPTURE_DIR:?Set CAPTURE_DIR to an output directory outside the project}"
: "${RUNTIME_DIR:?RUNTIME_DIR must point to the worker runtime}"

PROJECT_DIR="$(pwd -P)"
CAPTURE_DIR="$(/usr/bin/time -p realpath -m "$CAPTURE_DIR")"
case "$CAPTURE_DIR/" in
  "$PROJECT_DIR/"*) echo "Capture output must be outside the project: $CAPTURE_DIR" >&2; exit 1 ;;
esac
/usr/bin/time -p mkdir -p "$CAPTURE_DIR"
/usr/bin/time -p test -f "$PROJECT_DIR/index.html"
/usr/bin/time -p test -f "$RUNTIME_DIR/scripts/default-capture.mjs"

# Capture both viewports even when the page reports a rendering error, then fail
# the validation after preserving the evidence. The helper opens CAPTURE_URL verbatim.
CAPTURE_LOG="$CAPTURE_DIR/capture.log"
CAPTURE_STATUS=0
if CAPTURE_STRICT=0 CAPTURE_READY_SELECTOR='#scene' /usr/bin/time -p node "$RUNTIME_DIR/scripts/default-capture.mjs" >"$CAPTURE_LOG" 2>&1; then
  :
else
  CAPTURE_STATUS=$?
fi
/usr/bin/time -p cat "$CAPTURE_LOG"
if (( CAPTURE_STATUS != 0 )); then
  if (( CAPTURE_STATUS == 75 )); then exit 75; fi
  echo "Browser capture failed (status $CAPTURE_STATUS)." >&2
  exit 1
fi

/usr/bin/time -p node --input-type=module - "$CAPTURE_LOG" "$CAPTURE_DIR" <<'NODE'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
const [logPath, output] = process.argv.slice(2)
const expected = ['final-desktop.png', 'final-mobile.png']
for (const name of expected) {
  const path = join(output, name)
  const info = statSync(path)
  if (!info.isFile() || info.size < 24 || readFileSync(path).subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    throw new Error(`Capture did not produce a valid PNG: ${name}`)
  }
}
const errors = readFileSync(logPath, 'utf8').split(/\r?\n/).filter(line =>
  line && !/^Capture (desktop|mobile): /.test(line) && !/^(real|user|sys) [0-9.]+$/.test(line)
)
if (errors.length) throw new Error(`Page/rendering errors detected: ${errors.join('; ')}`)
console.log('Desktop and mobile screenshots are valid; no page errors detected.')
NODE
