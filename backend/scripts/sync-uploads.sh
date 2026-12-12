#!/bin/sh
# Two-way sync of backend/uploads with the VPS (local and live share one DB, so both need every image).
# Upload names are random UUIDs and never change, so syncing = copying whatever each side lacks.
# ponytail: deletions don't propagate (a removed image lingers on the other side); add a tombstone list if disk matters.
set -e
HOST=${ORIER_SSH:-root@200.141.13.19}
REMOTE=/srv/orier/shared/uploads
cd "$(dirname "$0")/.." && mkdir -p uploads && cd uploads
T=$(mktemp -d) && trap 'rm -rf "$T"' EXIT

find . -type f | sort > "$T/local"
ssh "$HOST" "mkdir -p $REMOTE && cd $REMOTE && find . -type f | sort" > "$T/remote"

comm -23 "$T/local" "$T/remote" > "$T/up"
comm -13 "$T/local" "$T/remote" > "$T/down"

[ -s "$T/up" ] && tar -cf - -T "$T/up" | ssh "$HOST" "tar -xf - -C $REMOTE && chown -R orier:orier $REMOTE"
[ -s "$T/down" ] && ssh "$HOST" "cd $REMOTE && tar -cf - -T -" < "$T/down" | tar -xf -
echo "uploaded $(wc -l < "$T/up"), downloaded $(wc -l < "$T/down")"
