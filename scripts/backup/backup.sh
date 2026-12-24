#!/usr/bin/env bash
# A full copy of the app's data in one encrypted file: families, sign-ins, money, audit log, plus the
# tables and functions themselves.
#
#   BACKUP_DB_URL=... BACKUP_PASSPHRASE=... bash scripts/backup/backup.sh /folder/to/keep/it
#
# Reads only. The address is the "Session pooler" one in Supabase, Connect. Choose a long passphrase
# and keep it somewhere other than the file: without it the copy can't be opened by anybody.
# Not in the file: the push keys (new ones are made, and phones turn notifications on again), the
# function secrets and the dashboard's settings.
set -euo pipefail
umask 077
[ -n "${BACKUP_DB_URL:-}" ] && [ "${#BACKUP_PASSPHRASE}" -ge 16 ] || { echo "Set BACKUP_DB_URL and a BACKUP_PASSPHRASE of 16 characters or more."; exit 2; }
to=${1:?folder}; mkdir -p "$to"
. "$(dirname "$0")/lib.sh"
export PGURL=$BACKUP_DB_URL
t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
# One moment in time for everything: the app keeps working while this reads.
mkfifo "$t/in"; pgq <"$t/in" >"$t/out" & exec 4>"$t/in"
echo "begin isolation level repeatable read, read only; select 'snap ' || pg_export_snapshot();" >&4
for _ in $(seq 100); do snap=$(sed -n 's/^snap //p' "$t/out"); [ -n "$snap" ] && break; sleep 0.2; done
[ -n "$snap" ] || { echo "Couldn't read the database. Nothing was saved."; exit 1; }
pg pg_dump --schema-only --no-owner --snapshot="$snap" --schema=public --schema=private --schema=hooks >"$t/1-schema.sql"
pg pg_dump --data-only --no-owner --snapshot="$snap" --table='public.*' --table='private.*' --table=auth.users --table=auth.identities --table=auth.mfa_factors >"$t/2-data.sql"
pgq -c "$FINGERPRINT" >"$t/q.sql"
{ echo "select 'rows';"; cat "$t/q.sql"; echo 'commit;'; } >&4; exec 4>&-; wait
sed '1,/^rows$/d' "$t/out" >"$t/fingerprints.txt"; rm -f "$t/q.sql" "$t/in" "$t/out"
# What pg_dump leaves out: sign-up triggers, jobs, the list of live tables and the API's check.
pgq -c "select pg_get_triggerdef(t.oid) || ';' from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'auth'::regnamespace and not t.tgisinternal" >"$t/3-triggers.sql"
pgq -c "select format('alter publication supabase_realtime add table %I.%I;', schemaname, tablename) from pg_publication_tables where pubname = 'supabase_realtime'" >"$t/4-live-tables.sql"
pgq -c "select format('select cron.schedule(%L, %L, %L);', jobname, schedule, command) from cron.job where jobname is not null" >"$t/5-jobs.sql"
pgq -c "select format('alter role %I set %s = %L;', r.rolname, split_part(c, '=', 1), substr(c, strpos(c, '=') + 1)) from pg_roles r, unnest(r.rolconfig) c where r.rolname = 'authenticator' and c like 'pgrst.%'" >"$t/6-api.sql"
echo "notify pgrst, 'reload config';" >>"$t/6-api.sql"
grep -q db_pre_request "$t/6-api.sql" || { echo "This database has no check before each call (hooks.pre_request). Nothing was saved."; exit 1; }
pgq -c "$GRANTS" >"$t/grants.txt"
f="$to/teen-invest-$(date -u +%Y%m%d-%H%M%S).tar.gpg"
tar -C "$t" -cz . | gpg --batch --yes --quiet --symmetric --cipher-algo AES256 --pinentry-mode loopback --passphrase-fd 3 -o "$f" 3<<<"$BACKUP_PASSPHRASE"
echo "Saved $f: $(wc -l <"$t/fingerprints.txt") tables, $(awk -F'|' '{s+=$2} END {print s}' "$t/fingerprints.txt") rows, $(du -h "$f" | cut -f1)"
echo "Copy it off this machine, then test it with restore.sh into a separate project."
