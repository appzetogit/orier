#!/bin/sh
# Ship main to the VPS. Run as root on the server: sh /srv/orier/app/deploy/deploy.sh
# Pulls, installs, builds the site, then restarts API instances one at a time (zero downtime with 2+ instances).
set -e
export PATH=/opt/node24/bin:$PATH HOME=/srv/orier
as() { runuser -u orier -- "$@"; }
cd /srv/orier/app

as git pull -q --ff-only

cd backend
as npm ci --omit=dev --no-audit --no-fund --loglevel=error
as node --env-file=/srv/orier/shared/.env src/db/migrate.ts

cd ../frontend
as npm ci --no-audit --no-fund --loglevel=error
as npx tsc -b
as env VITE_API_URL=https://api.orier.app/v1 npx vite build --outDir dist.new --emptyOutDir --logLevel warn
as sh -c 'rm -rf dist && mv dist.new dist'

for unit in $(systemctl list-units 'orier-api@*' --no-legend --plain | awk '{print $1}'); do
  port=${unit#orier-api@}; port=${port%.service}
  systemctl restart "$unit"
  i=0; until curl -fs "http://127.0.0.1:$port/ready" >/dev/null; do
    i=$((i+1)); [ $i -gt 30 ] && { journalctl -u "$unit" -n 30 --no-pager; exit 1; }; sleep 1
  done
  echo "$unit ready"
done
