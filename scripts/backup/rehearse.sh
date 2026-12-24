#!/usr/bin/env bash
# Rehearses a backup and a restore with the local copy's made-up data: back up, restore into a second,
# empty database, compare every table. Also proves that a wrong passphrase and a non-empty database
# are refused.
set -euo pipefail
cd "$(dirname "$0")/../.."
L=postgresql://postgres:postgres@127.0.0.1:54322
A=postgresql://supabase_admin:postgres@127.0.0.1:54322
. scripts/backup/lib.sh
w=$(mktemp -d); trap 'rm -rf "$w"' EXIT
psql "$A/postgres" -qAt -c 'drop database if exists restore_rehearsal' -c 'create database restore_rehearsal owner postgres' 2>/dev/null
# An empty project: the same extensions and sign-in tables, no app.
PGURL=$A/postgres pg pg_dump --schema-only --schema=auth >"$w/auth.sql"
psql "$A/restore_rehearsal" -q -v ON_ERROR_STOP=1 >/dev/null 2>"$w/err" <<SQL || { head -5 "$w/err"; exit 1; }
create schema extensions; create schema vault;
create extension if not exists pgcrypto schema extensions; create extension if not exists "uuid-ossp" schema extensions;
create publication supabase_realtime;
$(grep -vE '^CREATE TRIGGER .* EXECUTE FUNCTION private\.' "$w/auth.sql")
SQL
export BACKUP_PASSPHRASE; BACKUP_PASSPHRASE=$(openssl rand -hex 16)
s=$(date +%s)
BACKUP_DB_URL=$A/postgres bash scripts/backup/backup.sh "$w/out" | head -1 | sed "s#$w/##"
f=$(ls "$w"/out/*.gpg)
BACKUP_PASSPHRASE=wrong-wrong-wrong RESTORE_DB_URL=$A/restore_rehearsal bash scripts/backup/restore.sh "$f" >/dev/null 2>&1 && { echo "A wrong passphrase was accepted"; exit 1; }
RESTORE_DB_URL=$A/postgres bash scripts/backup/restore.sh "$f" >"$w/no" 2>&1 && { echo "A database with families was accepted"; exit 1; }
grep -q '^Not empty' "$w/no" || { cat "$w/no"; exit 1; }
RESTORE_DB_URL=$A/restore_rehearsal bash scripts/backup/restore.sh "$f"
echo "Backup and restore took $(( $(date +%s) - s )) seconds. A wrong passphrase and a database in use were both refused."
psql "$A/postgres" -qAt -c 'drop database restore_rehearsal'
