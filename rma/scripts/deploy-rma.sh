#!/usr/bin/env zsh
# Deploy the committed rma/ tree to the RMA server without a broken window:
# the new build is made beside the live one and swapped in during a ~10 s restart.
# Usage (from the repository root or rma/): rma/scripts/deploy-rma.sh [--migrate]
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[[ "$(ssh -o BatchMode=yes rma-vps hostname)" == "srv2077538" ]] || { echo "wrong host"; exit 1; }
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
git archive --format=tar HEAD:rma | tar -xf - -C "$tmp"
EX=(--exclude=.env --exclude='.env.*' --exclude=node_modules --exclude=.next --exclude=.next-build
    --exclude=.next-old --exclude=.tars-session.json --exclude=__pycache__ --exclude=/.private-uploads/
    --exclude=/public/site-cars/ --exclude=next-env.d.ts --exclude=tsconfig.tsbuildinfo
    --exclude=/verification/ --exclude=.playwright-cli/ --exclude=/tmp/)
rsync -ac --delete "${EX[@]}" "$tmp"/ rma-vps:/opt/rma-crm/platform/
MIGRATE=0; [[ "${1:-}" == "--migrate" ]] && MIGRATE=1
# One id per deploy: pages left open from an older build see the mismatch and reload
# instead of calling Server Actions the new build no longer has ("Failed to find Server Action").
DPL="$(git rev-parse --short=12 HEAD)-$(date -u +%Y%m%d%H%M%S)"
ssh -o BatchMode=yes -o ServerAliveInterval=30 rma-vps "MIGRATE=$MIGRATE DPL=$DPL bash -s" <<'REMOTE'
set -euo pipefail
cd /opt/rma-crm/platform
if [ "$MIGRATE" = 1 ]; then python3 scripts/with-rma-service-env.py npm run -s migrate; fi
rm -rf .next-build
NEXT_DEPLOYMENT_ID=$DPL NEXT_DIST_DIR=.next-build python3 scripts/with-rma-service-env.py npm run -s build > /tmp/rma-build.log 2>&1 \
  || { echo "build failed, live site untouched"; tail -30 /tmp/rma-build.log; exit 1; }
systemctl stop rma-crm
rm -rf .next-old; mv .next .next-old; mv .next-build .next
systemctl start rma-crm
sleep 9; systemctl is-active rma-crm
REMOTE
curl -sS -o /dev/null -w 'site %{http_code}\n' --max-time 20 https://crm.rma.network/
