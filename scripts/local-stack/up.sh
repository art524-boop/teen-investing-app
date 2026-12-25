#!/usr/bin/env bash
# Stage 15: the whole back end (Postgres, Auth, Realtime, Edge Functions, jobs) on this thread's own
# machine. No Supabase connector, no live database, no cost. Made-up data only.
#
#   bash up.sh /path/to/repo        (run "npm ci" in the repo first; safe to run again)
#
# Leaves: <repo>/.env pointing at 127.0.0.1, and $S15_HOME/env.sh with the test settings
# (source it, never print it). First run downloads about 8 GB of images.
set -euo pipefail
REPO=$(cd "$1" && pwd); HERE=$(cd "$(dirname "$0")" && pwd)
export S15_HOME=${S15_HOME:-/tmp/stage15-local}; mkdir -p "$S15_HOME"; chmod 700 "$S15_HOME"
DB=postgresql://postgres:postgres@127.0.0.1:54322/postgres
say() { echo "[local] $*"; }
[ -d "$REPO/node_modules/supabase" ] || { say "run npm ci in the repo first"; exit 1; }

grep -qE '^\s*"auto_expose_new_tables": false' "$REPO/supabase/config.jsonc" || {
  say 'first set "auto_expose_new_tables": false in supabase/config.jsonc. The live project works that way: without it, a missing GRANT passes here and fails on live.'; exit 1; }

# 1. Docker
if ! docker info >/dev/null 2>&1; then
  (nohup dockerd >"$S15_HOME/dockerd.log" 2>&1 &)
  for _ in $(seq 30); do docker info >/dev/null 2>&1 && break; sleep 1; done
fi

# 2. Database with every migration in the repo, then the Stage 14 go-live settings (as on live)
cd "$REPO"
if ! curl -s -o /dev/null -m 3 http://127.0.0.1:54321/auth/v1/health; then
  say "starting Supabase (about 2 minutes the first time)"
  # Our ports sit in the range Linux hands to outgoing connections, so a download can hold one just as a
  # container needs it. On GitHub's machines, keep them free.
  if [ "${GITHUB_ACTIONS:-}" = true ]; then sudo sysctl -qw net.ipv4.ip_local_reserved_ports=54320-54329; fi
  npx supabase start -x studio,imgproxy,logflare,vector,postgres-meta,supavisor >"$S15_HOME/start.log" 2>&1 \
    || { tail -5 "$S15_HOME/start.log" | cut -c1-1000; exit 1; }
fi
# push_kick() names the live address, so its job must never run here.
psql "$DB" -qAt -c "select cron.unschedule(jobid) from cron.job where jobname = 'push-kick'" >/dev/null
psql "$DB" -qAt -v ON_ERROR_STOP=1 -f supabase/golive/stage14_golive.sql >/dev/null
psql "$DB" -qAt -c "update public.app_settings set value = 1 where key = 'garden_2027'" >/dev/null # stage15a_golive.sql, without the live address

# 3. Throwaway local settings, made once per machine and never printed
if [ ! -f "$S15_HOME/fn.env" ]; then
  (umask 077
   printf 'TEEN_PIN_SECRET=local-%s\nPARENT_PIN_SECRET=local-%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" >"$S15_HOME/fn.env"
   printf 'export DEMO_CODE=LOCAL%s\nexport E2E_PASSWORD=Lt-%s\n' "$(openssl rand -hex 4 | tr a-f A-F)" "$(openssl rand -hex 12)" >"$S15_HOME/secrets.sh")
fi
# Emails from the queue go to the local mail catcher (http://127.0.0.1:54324), never outside.
grep -q EMAIL_PROVIDER "$S15_HOME/fn.env" || printf 'EMAIL_PROVIDER=mailpit\nEMAIL_URL=http://%s:8025\n' "$(docker ps --format '{{.Names}}' | grep '^supabase_inbucket_' | head -1)" >>"$S15_HOME/fn.env"
psql "$DB" -qAt -c "update private.providers set provider = 'mailpit', live = true, keys_ready = true where kind = 'email'" >/dev/null 2>&1 || true
psql "$DB" -qAt -c "update public.app_settings set value = 1 where key = 'recovery_requests'" >/dev/null # off on live until an email sender is connected
. "$S15_HOME/secrets.sh"
psql "$DB" -qAt -v h="$(printf %s "$DEMO_CODE" | sha256sum | cut -d' ' -f1)" >/dev/null <<'SQL'
insert into private.demo_family (id, code_hash) values (1, :'h') on conflict (id) do update set code_hash = excluded.code_hash;
SQL

# 4. Edge Functions, fetching npm packages through the mirror
IMG=$(docker images --format '{{.Repository}}:{{.Tag}}' | grep edge-runtime | head -1)
GW=$(docker network ls --format '{{.Name}}' | grep '^supabase_network_' | head -1 | xargs -I{} docker network inspect {} --format '{{(index .IPAM.Config 0).Gateway}}')
curl -s -o /dev/null -m 2 http://127.0.0.1:4873/preact || (MIRROR_HOST="http://$GW:4873" nohup node "$HERE/npm-mirror.mjs" >"$S15_HOME/mirror.log" 2>&1 &)
if ! docker image inspect "$IMG" --format '{{json .Config.Env}}' | grep -q NPM_CONFIG_REGISTRY; then
  mkdir -p "$S15_HOME/img"; printf 'FROM %s\nENV NPM_CONFIG_REGISTRY=http://%s:4873/\n' "$IMG" "$GW" >"$S15_HOME/img/Dockerfile"
  docker build -q -t "$IMG" "$S15_HOME/img" >/dev/null
fi
if [ -f "$S15_HOME/serve.pid" ]; then kill "$(cat "$S15_HOME/serve.pid")" 2>/dev/null || true; sleep 1; fi
{ docker ps -a --format '{{.Names}}' | grep '^supabase_edge_runtime_' || true; } | xargs -r docker rm -f >/dev/null
nohup npx supabase functions serve --env-file "$S15_HOME/fn.env" >"$S15_HOME/functions.log" 2>&1 &
echo $! >"$S15_HOME/serve.pid"

# 5. App settings: local only
KEY=$(npx supabase status -o json 2>/dev/null | node -pe 'JSON.parse(require("fs").readFileSync(0)).PUBLISHABLE_KEY')
printf 'VITE_SUPABASE_URL=http://127.0.0.1:54321\nVITE_SUPABASE_PUBLISHABLE_KEY=%s\n' "$KEY" >"$REPO/.env"
cat >"$S15_HOME/env.sh" <<EOT
. "$S15_HOME/secrets.sh"
export DB=$DB $( [ -e /opt/pw-browsers/chromium ] && echo "PW_CHROMIUM=/opt/pw-browsers/chromium" ) APP=http://localhost:4190 APP_URL=http://localhost:4190
EOT

# 6. Prove it: a private demo copy opens
for _ in $(seq 40); do
  R=$(curl -s -m 20 -X POST http://127.0.0.1:54321/functions/v1/demo-login -H "apikey: $KEY" -H 'content-type: application/json' \
      -d "{\"code\":\"$DEMO_CODE\",\"as\":\"parent\",\"copy\":true}" | node -pe 'try{JSON.parse(require("fs").readFileSync(0)).session?"ok":"no"}catch{"no"}')
  [ "$R" = ok ] && break; sleep 2
done
[ "$R" = ok ] && say "ready: database, sign-in, server functions and a private demo copy all work" || { say "server functions not answering, see $S15_HOME/functions.log"; exit 1; }
