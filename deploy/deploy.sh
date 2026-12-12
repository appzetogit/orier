#!/bin/sh
# Ship main to the VPS. Run as root on the server: sh /srv/orier/app/deploy/deploy.sh
# Pulls, installs, builds the site, then restarts API instances one at a time (zero downtime with 2+ instances).
set -e
export PATH=/opt/node24/bin:$PATH HOME=/srv/orier
as() { runuser -u orier -- "$@"; }
cd /srv/orier/app

# Refuse code with the fingerprints of the npm "init" malware force-pushed here on 2026-12-12 (same list as the
# ~/.git-guard hook on the dev PC): payload files, npm/gradle hooks that run them, code hidden after long whitespace,
# obfuscated loaders, the campaign's C2 address. Bracketed letters keep this file from matching itself.
# Runs in this already-deployed copy, before the pulled one (which could have had the check removed) takes over.
guard() {
  bad=$( (as git grep -IlE 'no[d]e +(init|service)|[[:space:]]{150,}[^[:space:]]|zEV[i]nZFDjZJZxIv|9[5]\.135\.181\.84|_0[x][0-9a-f]{4,}|glob[a]l\[.(r|m).\] *=' origin/main -- . ':!*.min.js' ':!*package-lock.json'
          as git ls-tree -r --name-only origin/main | grep -E '(^|/)(init|config\.bat)$|android/service$') || true)
  [ -z "$bad" ] || { echo "DEPLOY REFUSED: origin/main looks infected:"; echo "$bad"; exit 1; }
}

# Re-run from the freshly pulled copy: sh keeps reading the old file otherwise.
# --ff-only also refuses a force-pushed (rewritten) main.
[ -z "$ORIER_PULLED" ] && { as git fetch -q origin; guard; as git merge -q --ff-only origin/main; ORIER_PULLED=1 exec sh "$0"; }

cd backend
as npm ci --omit=dev --no-audit --no-fund --loglevel=error
as node --env-file=/srv/orier/shared/.env src/db/migrate.ts

cd ../frontend
as npm ci --no-audit --no-fund --loglevel=error
as npx tsc -b
as env VITE_API_URL=https://api.orier.app/v1 npx vite build --outDir dist.new --emptyOutDir --logLevel warn
as sh -c 'rm -rf dist && mv dist.new dist'

for unit in $(ls /etc/systemd/system/multi-user.target.wants | grep '^orier-api@'); do
  port=${unit#orier-api@}; port=${port%.service}
  systemctl restart "$unit"
  i=0; until curl -fs "http://127.0.0.1:$port/ready" >/dev/null; do
    i=$((i+1)); [ $i -gt 30 ] && { journalctl -u "$unit" -n 30 --no-pager; exit 1; }; sleep 1
  done
  echo "$unit ready"
done
