#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

: "${CAPTURE_URL:?Set CAPTURE_URL to the exact preview URL}"
: "${CAPTURE_DIR:?Set CAPTURE_DIR to the evidence output directory}"
export CAPTURE_STRICT=1

# The runtime capture runner opens the supplied URL at desktop and mobile sizes,
# waits for load/fonts/render readiness, writes final-*.png and closes its browser.
exec /usr/bin/time -p node "${RUNTIME_DIR:?}/scripts/default-capture.mjs"
