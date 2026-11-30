#!/usr/bin/env bash
# Full TARS → RMA CRM sync, run from a machine INSIDE the UAE (TARS drops connections from
# the RMA VDS network, so the login and export cannot run on the server).
#
#   1. log into TARS with the stored credentials; the email OTP is read from the OTP
#      mailbox on the RMA mail server over SSH (never printed)
#   2. export vehicles + contracts read-only to a private temp dir
#   3. copy the export to the VDS, apply `tars-sync.ts --from-samples --commit` there
#   4. refresh Rent-board cards, delete the export on both sides
#
# Usage: scripts/run-tars-sync-from-operator.sh [--dry-run]
set -euo pipefail
cd "$(dirname "$0")/.."
DRY=""; COMMIT="--commit"; if [ "${1:-}" = "--dry-run" ]; then DRY=1; COMMIT=""; fi
HOST="${RMA_SSH_HOST:-rma-vps}"
[ "$(ssh -o BatchMode=yes "$HOST" hostname)" = "srv2077538" ] || { echo "[tars-sync] wrong host — refusing"; exit 1; }

WORK="$(mktemp -d)"; chmod 700 "$WORK"
export TARS_OUT_DIR="$WORK" TARS_OTP_FILE="$WORK/otp.txt" TARS_OTP_CHANNEL=email
cleanup() { [ -n "${OTP_PID:-}" ] && kill "$OTP_PID" 2>/dev/null || true; rm -rf "$WORK"; ssh -o BatchMode=yes "$HOST" 'rm -f /root/rma-tars-import/tars-*.json' || true; }
trap cleanup EXIT

# OTP relay: the server script exits once a fresh RTA code exists; fetch it over SSH.
( ssh -o BatchMode=yes "$HOST" 'TARS_OTP_FILE=/root/.rma-tars-otp.txt python3 /opt/rma-crm/platform/scripts/tars-otp-maildir.py >/dev/null && cat /root/.rma-tars-otp.txt; rm -f /root/.rma-tars-otp.txt' > "$WORK/otp.tmp" && [ -s "$WORK/otp.tmp" ] && (umask 077; mv "$WORK/otp.tmp" "$TARS_OTP_FILE") ) &
OTP_PID=$!

npx tsx scripts/tars-fetch-to-json.ts
kill "$OTP_PID" 2>/dev/null || true; OTP_PID=""

ssh -o BatchMode=yes "$HOST" 'install -d -m 700 /root/rma-tars-import'
rsync -a "$WORK/tars-vehicles.json" "$WORK/tars-rentals.json" "$HOST":/root/rma-tars-import/
ssh -o BatchMode=yes "$HOST" "cd /opt/rma-crm/platform && python3 scripts/with-rma-service-env.py npx tsx scripts/tars-sync.ts --from-samples $COMMIT --vehicles-file=/root/rma-tars-import/tars-vehicles.json --rentals-file=/root/rma-tars-import/tars-rentals.json 2>&1 | grep -v 'injected env' | grep -vE '^\s+\[(update|insert)\]' | tail -12"
[ -z "$DRY" ] && ssh -o BatchMode=yes "$HOST" 'systemctl start rma-rental-operations.service' || true
echo "[tars-sync] done $(date -u +%FT%TZ)"
