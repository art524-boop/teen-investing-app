# Shared by the backup scripts. Uses PostgreSQL 17 tools: this machine's if new enough, else a
# container's.
have=$(pg_dump --version 2>/dev/null | grep -oE '[0-9]+' | head -1 || true)
if [ "${have:-0}" -lt 17 ]; then
  PG_IMAGE=${PG_IMAGE:-$(docker images --format '{{.Repository}}:{{.Tag}}' 2>/dev/null | grep -E 'supabase/postgres:17' | head -1)}
  PG_IMAGE=${PG_IMAGE:-postgres:17-alpine}
  # The address holds a password, so it goes in as a setting and never on the command line.
  pg() { docker run --rm -i --network host -e PGURL --entrypoint sh "$PG_IMAGE" -c 'c=$1; shift; exec "$c" "$PGURL" "$@"' sh "$@"; }
fi
[ "${have:-0}" -lt 17 ] || pg() { local c=$1; shift; "$c" "$PGURL" "$@"; }
pgq() { pg psql -qAt -v ON_ERROR_STOP=1 "$@"; }
# Row count and fingerprint of every table, for comparing two databases.
FINGERPRINT="select format('select %L, count(*), coalesce(md5(string_agg(md5(t::text), '''' order by md5(t::text))), ''-'') from %I.%I t;', n.nspname || '.' || c.relname, n.nspname, c.relname)
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where c.relkind = 'r' and (n.nspname in ('public', 'private') or (n.nspname = 'auth' and c.relname in ('users', 'identities', 'mfa_factors')))
 order by 1"
# Who may use each table, view and function: a restored copy must allow exactly the same.
GRANTS="select n.nspname || '.' || c.relname || ' ' || array_to_string(array(select split_part(g.a::text, '/', 1) from unnest(c.relacl) g(a) where g.a::text ~ '^(anon|authenticated|service_role)?=' order by 1), ' ')
  from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public', 'private', 'hooks') and c.relkind in ('r', 'v', 'm', 'S')
union all select n.nspname || '.' || p.proname || '(' || oidvectortypes(p.proargtypes) || ') ' || coalesce(array_to_string(array(select split_part(g.a::text, '/', 1) from unnest(p.proacl) g(a) where g.a::text ~ '^(anon|authenticated|service_role)?=' order by 1), ' '), 'default')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private', 'hooks') order by 1"
# The parent PIN is asked for by a check that runs before every call, set on the API's own login.
API_CHECK="select exists (select 1 from pg_roles r, unnest(r.rolconfig) c where r.rolname = 'authenticator' and c = 'pgrst.db_pre_request=hooks.pre_request')"
