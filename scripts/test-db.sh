#!/usr/bin/env bash
# Every database suite against the local copy, all at once. Each runs in one transaction that is
# rolled back.   bash scripts/test-db.sh [name-part]     Logs: ${OUT:-/tmp/test-db}
set -uo pipefail
cd "$(dirname "$0")/.."
DB=${DB:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}; OUT=${OUT:-/tmp/test-db}
case "$DB" in *@127.0.0.1:*|*@localhost:*) ;; *) echo "Only runs on a local database."; exit 2 ;; esac
mkdir -p "$OUT"; rm -f "$OUT"/*.log
pids=(); bad=0
one() {
  local n; n=$(basename "$1" .sql)
  # A suite's own begin/rollback would end the wrapper early, so those lines are dropped.
  { echo "begin; set local teen.wrapped = 'yes';"; cat supabase/tests/fixtures/families.sql; sed -E '/^(begin|commit|rollback)( transaction)?;[[:space:]]*$/Id' "$1"; echo 'rollback;'; } \
    | psql "$DB" -qAt -v ON_ERROR_STOP=1 >"$OUT/$n.log" 2>&1
  local rc=$? p f; p=$(grep -cE '(^|\|)PASS' "$OUT/$n.log"); f=$(grep -cE '(^|\|)(FAIL|ERROR)|^psql:|ERROR:' "$OUT/$n.log")
  # Some suites end with one summary row: passed|total|problems.
  if [ "$p" = 0 ]; then p=$(tail -1 "$OUT/$n.log" | cut -d'|' -f1); f=$(tail -1 "$OUT/$n.log" | awk -F'|' '{print $2-$1}'); fi
  printf '%-26s pass %3d  fail %3d\n' "$n" "$p" "$f"
  [ $rc = 0 ] && [ "$f" = 0 ] && [ "$p" -gt 0 ]
}
for f in supabase/tests/*"${1:-}"*.sql; do one "$f" & pids+=($!); done
for p in "${pids[@]}"; do wait "$p" || bad=$((bad+1)); done
grep -hE '(^|\|)(FAIL|ERROR)|ERROR:' "$OUT"/*.log | cut -c1-300
echo "suites with a problem: $bad"; exit $((bad>0))
