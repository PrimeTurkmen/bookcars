#!/usr/bin/env bash
# Unattended TARS → RMA CRM sync ON THE VDS. TARS is only reachable through the UAE exit
# node behind rma-tars-gateway.service, so only this process is proxied.
#   login (Playwright) → OTP from the local OTP mailbox maildir → export → sync --commit
# Needs /etc/rma-crm-tars.env (root-only): TARS_USERNAME, TARS_PASSWORD.
set -euo pipefail
cd /opt/rma-crm/platform
set -a; . /etc/rma-crm-tars.env; set +a
export TARS_PROXY_URL="http://127.0.0.1:1056" HTTPS_PROXY="http://127.0.0.1:1056" HTTP_PROXY="http://127.0.0.1:1056" NO_PROXY="localhost,127.0.0.1" NODE_USE_ENV_PROXY=1
export TARS_CHROME_PATH="${TARS_CHROME_PATH:-$(ls -d /root/.agent-browser/browsers/chrome-*/chrome | tail -1)}"
export TARS_SESSION_FILE=/root/.rma-tars-session.json TARS_OTP_FILE=/root/.rma-tars-otp.txt TARS_OTP_CHANNEL=email FLEET_HOME_SLUG=rma

# Fail fast and loudly when the exit node is down instead of hanging in the browser.
curl -fsS -o /dev/null -m 25 -x "$TARS_PROXY_URL" https://tars.rta.ae/apps/business/en || { echo "[tars-sync] TARS unreachable through the gateway — is the exit node online?"; exit 3; }

python3 scripts/tars-otp-maildir.py >/dev/null 2>&1 &
OTP_PID=$!
trap 'kill $OTP_PID 2>/dev/null || true; rm -f "$TARS_OTP_FILE"' EXIT

MODE="--commit"; [ "${1:-}" = "--dry-run" ] && MODE=""
python3 scripts/with-rma-service-env.py npx tsx scripts/tars-sync.ts $MODE 2>&1 | grep -v 'injected env' | grep -vE '^\s+\[update\]'
echo "[tars-sync] done $(date -u +%FT%TZ)"
