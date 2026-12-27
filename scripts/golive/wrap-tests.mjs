// Writes the database tests in the only form that may be run on the live database: each one ends in an error on
// purpose, so everything it made (families, orders, documents, audit rows) is taken back, whatever runs it.
//   node scripts/golive/wrap-tests.mjs --out <empty folder> [--commit <full sha>] [name-part ...]
// It writes files and runs nothing. Run each file whole, in one go. The answer is the error itself:
//   "Rolled back as planned. rls_stage16: 93 pass, 0 fail."
// Any other error is a real one, and it is rolled back too. A file in supabase/tests/ has no begin and no rollback:
// never run one bare, except through scripts/test-db.sh, which only works on a local database.
//   --try <local database address>   runs the files there and checks that no table's row count changed,
//                                       between two runs of the app's every-minute job, which writes rows of its own.
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const opt = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1] }
const stop = (why) => { console.error(why); process.exit(2) }
const out = opt('--out'), commit = opt('--commit'), db = opt('--try')
if (!out) stop('Give an empty folder: --out <folder>')
if (commit && !/^[0-9a-f]{40}$/.test(commit)) stop('--commit needs the full sha')
if (db && !/@(127\.0\.0\.1|localhost):/.test(db)) stop('--try only runs on a local database')
fs.mkdirSync(out, { recursive: true })
if (fs.readdirSync(out).length) stop(`${out} is not empty`)

const DIR = 'supabase/tests'
// The copy in the commit, when one is given: that is what was reviewed.
const read = (f) => (commit ? execFileSync('git', ['show', `${commit}:${f}`], { encoding: 'utf8', maxBuffer: 1 << 26 }) : fs.readFileSync(f, 'utf8'))
const all = commit ? execFileSync('git', ['ls-tree', '--name-only', commit, `${DIR}/`], { encoding: 'utf8' }).split('\n').map((f) => path.basename(f)) : fs.readdirSync(DIR)
const suites = all.filter((f) => f.endsWith('.sql') && (!args.length || args.some((a) => f.includes(a)))).sort()
if (!suites.length) stop('No suite has that name')
const families = read(`${DIR}/fixtures/families.sql`)

/** The suite with its own begin/commit/rollback lines dropped, and each result kept in a table instead of printed. */
function collect(sql, name) {
  const lines = []
  let found = 0, body = null, inResult = false
  for (let line of sql.replace(/^(begin|commit|rollback)( transaction)?;[ \t]*$/gim, '').split('\n')) {
    // Only a statement of the file itself is a result, not one inside a function's body ($$ … $$).
    if (!body && !inResult && /^select\b/i.test(line)) { found++; inResult = true; line = `insert into pg_temp.wrapped_results (r) select to_jsonb(x) from (${line}` }
    if (inResult) { if (/;\s*$/.test(line)) { line = line.replace(/;\s*$/, ') x;'); inResult = false } }
    else for (const [mark] of line.replace(/--.*$/, '').matchAll(/\$[a-z_]*\$/gi)) body = !body ? mark : body === mark ? null : body
    lines.push(line)
  }
  if (!found || body || inResult) stop(`${name}: no results found, or a statement that never ends`)
  return lines.join('\n')
}

const wrap = (name, sql) => `-- ${name}, wrapped by scripts/golive/wrap-tests.mjs. Run it whole. It ends in an error on purpose.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '180s';
select set_config('teen.wrapped', 'yes', true);
create temp table wrapped_results (i bigint generated always as identity, r jsonb) on commit drop;
grant all on wrapped_results to public;
${families}
${collect(sql, name)}
reset role;
do $wrap$
declare p bigint; f bigint; bad text;
begin
  -- Most suites give a row for each check. A few give one row: pass, total, problems.
  select coalesce(sum(case when r ? 'total' then (r ->> 'pass')::bigint else (r::text ~ '"PASS')::integer end), 0),
         coalesce(sum(case when r ? 'total' then (r ->> 'total')::bigint - (r ->> 'pass')::bigint else (r::text !~ '"PASS')::integer end), 0),
         string_agg(left(r::text, 300), ' / ') filter (where case when r ? 'total' then (r ->> 'total') <> (r ->> 'pass') else r::text !~ '"PASS' end)
    into p, f, bad from pg_temp.wrapped_results;
  raise exception 'Rolled back as planned. ${name}: % pass, % fail.%', p, f, coalesce(' ' || bad, '');
end $wrap$;
rollback;
`
const files = suites.map((s) => { const name = s.replace(/\.sql$/, ''); fs.writeFileSync(path.join(out, s), wrap(name, read(`${DIR}/${s}`))); return [name, path.join(out, s)] })
if (!db) { console.log(`${files.length} files in ${out}. Run each one whole. Nothing has been run.`); process.exit(0) }

const count = () => execFileSync('psql', [db, '-qAt', '-c', `select string_agg(t || '=' || n, E'\\n' order by t) from (select table_schema || '.' || table_name t,
  (xpath('/row/c/text()', query_to_xml(format('select count(*) c from %I.%I', table_schema, table_name), false, true, '')))[1]::text n
  from information_schema.tables where table_type = 'BASE TABLE' and table_schema in ('public', 'private', 'auth')) z`], { encoding: 'utf8' }).trim().split('\n')
// The app's timed jobs write rows too. So the count starts just after the minute, once they have finished, and if
// one started before the last suite ended the whole run is done again: a row that moved is always a suite's doing.
const psql = (q) => execFileSync('psql', [db, '-qAt', '-c', q], { encoding: 'utf8' }).trim()
const lastJob = () => psql('select coalesce(max(runid), 0) from cron.job_run_details')
const quiet = () => psql(`select extract(second from clock_timestamp()) between 1 and 30
  and not exists (select 1 from cron.job_run_details where status not in ('succeeded', 'failed') and coalesce(start_time, now()) > now() - interval '5 minutes')`) === 't'
let bad = 0
for (let go = 1; ; go++) {
  for (let i = 0; !quiet(); i++) { if (i > 150) stop('The timed jobs have not rested for more than two minutes.'); await new Promise((r) => setTimeout(r, 1000)) }
  const job = lastJob(), before = count(), lines = []
  bad = 0
  for (const [name, file] of files) {
    const said = spawnSync('psql', [db, '-qAt', '-v', 'ON_ERROR_STOP=1', '-f', file], { encoding: 'utf8' }).stderr.split('\n').find((l) => /ERROR:/.test(l)) ?? 'no answer'
    const ok = /Rolled back as planned\. .*: [1-9]\d* pass, 0 fail\./.test(said)
    if (!ok) bad++
    lines.push(`${ok ? 'PASS' : 'FAIL'} | ${said.replace(/^.*ERROR:\s*/, '').replace(/^(?!Rolled back)/, `${name}: `).slice(0, 400)}`)
  }
  const after = count(), moved = after.filter((l, i) => l !== before[i])
  if (lastJob() !== job && go < 4) { console.log('A timed job started meanwhile. Counting again.'); continue }
  if (moved.length) bad++
  console.log([...lines, moved.length ? `FAIL | rows left behind: ${moved.join(', ')}` : `PASS | ${before.length} tables hold exactly as many rows as before`].join('\n'))
  break
}
process.exit(bad ? 1 : 0)
