#!/usr/bin/env bash
# Puts a backup into an EMPTY database, all or nothing, then checks every table against the copy.
#
#   RESTORE_DB_URL=... BACKUP_PASSPHRASE=... bash scripts/backup/restore.sh file.tar.gpg
#
# Use a new Supabase project in Sydney. It refuses a database that already has families in it.
# Afterwards: set the function secrets, deploy the functions, set private.app_config functions_url,
# and point the app at the new address. The jobs start only with JOBS=1.
set -euo pipefail
umask 077
[ -n "${RESTORE_DB_URL:-}" ] && [ -n "${BACKUP_PASSPHRASE:-}" ] || { echo "Set RESTORE_DB_URL and BACKUP_PASSPHRASE."; exit 2; }
file=${1:?backup file}
. "$(dirname "$0")/lib.sh"
export PGURL=$RESTORE_DB_URL
[ "$(pgq -c "select to_regclass('public.families') is null and not exists (select 1 from auth.users)")" = t ] || { echo "Not empty: that database already has the app's tables or sign-ins. Nothing was changed."; exit 1; }
t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
gpg --batch --quiet --decrypt --pinentry-mode loopback --passphrase-fd 3 "$file" 3<<<"$BACKUP_PASSPHRASE" | tar -C "$t" -xz
{
  echo 'begin;'
  # The new project already has an empty "public".
  sed -E '/^CREATE SCHEMA public;/d' "$t/1-schema.sql"
  echo "set local session_replication_role = replica;"
  cat "$t/2-data.sql"
  echo "set local session_replication_role = origin;"
  # Settings on the API's own login: the check that runs before every call (the parent PIN).
  cat "$t/6-api.sql"
  cat "$t/3-triggers.sql" "$t/4-live-tables.sql"
  [ "${JOBS:-0}" = 1 ] && cat "$t/5-jobs.sql"
  echo 'commit;'
} | pgq >/dev/null
[ "$(pgq -c "$API_CHECK")" = t ] || { echo "The check that runs before every call isn't set, so the parent PIN would not be asked for. Don't use this copy."; exit 1; }
pgq -c "$GRANTS" >"$t/g.txt"; diff "$t/grants.txt" "$t/g.txt" >/dev/null || { echo "The permissions differ from the copy. Don't use this one: $(diff "$t/grants.txt" "$t/g.txt" | grep -c '^[<>]') line(s)."; diff "$t/grants.txt" "$t/g.txt" | head -20; exit 1; }
pgq -c "$FINGERPRINT" >"$t/q.sql"; pgq <"$t/q.sql" >"$t/now.txt"
if diff "$t/fingerprints.txt" "$t/now.txt" >"$t/diff.txt"; then
  echo "Restored: $(wc -l <"$t/now.txt") tables, $(awk -F'|' '{s+=$2} END {print s}' "$t/now.txt") rows, every table the same as the copy."
else
  echo "The restored data differs from the copy in: $(grep -oE '^[<>] [a-z_.]+' "$t/diff.txt" | cut -c3- | sort -u | tr '\n' ' ')"; exit 1
fi
