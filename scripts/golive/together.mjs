// Writes the SQL that applies several migrations as ONE transaction on the live database: all of them, or none.
//   node scripts/golive/together.mjs 066 067 068 069 [--commit <full sha>] [--base <address>]
// It prints two statements and runs nothing. The files are too long to paste, so the database reads them from this
// public repository at one exact commit, checks each file's fingerprint against the copy here, and only then runs
// them, each recorded under its own number. Run statement 1, wait ten seconds, then run statement 2.
// Any error, a changed file or a missing one leaves the database exactly as it was.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'

const args = process.argv.slice(2)
const opt = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1] }
const commit = opt('--commit') ?? execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const base = opt('--base') ?? `https://raw.githubusercontent.com/art524-boop/teen-investing-app/${commit}/supabase/migrations`
if (!/^[0-9a-f]{40}$/.test(commit) || !args.length) { console.error('Give the migration numbers, such as 066 067 068 069'); process.exit(2) }

const DIR = 'supabase/migrations'
const files = args.map((n) => {
  const found = fs.readdirSync(DIR).filter((f) => new RegExp(`^\\d{14}_${n}_[a-z0-9_]+\\.sql$`).test(f))
  if (found.length !== 1) { console.error(`There is no single migration ${n}`); process.exit(2) }
  // The copy in the commit, not the working folder: that is what the database will read.
  const body = execFileSync('git', ['show', `${commit}:${DIR}/${found[0]}`], { maxBuffer: 1 << 26 })
  return { file: found[0], version: found[0].slice(0, 14), name: found[0].slice(15, -4), sha: createHash('sha256').update(body).digest('hex') }
})
const urls = files.map((f) => `'${base}/${f.file}'`).join(',\n  ')

console.log(`-- Statement 1: ask for the files. Changes nothing.
select net.http_get(url := u, timeout_milliseconds := 20000) from unnest(array[
  ${urls}]) u;

-- Statement 2: check and run them, all or nothing.
do $together$
declare f record; v_body text;
begin
  for f in select * from (values
${files.map((x, i) => `    (${i + 1}, '${x.version}', '${x.name}', '${x.sha}')`).join(',\n')}) t(n, version, name, sha) order by n
  loop
    if exists (select 1 from supabase_migrations.schema_migrations where version = f.version) then raise exception '% is already applied', f.name; end if;
    select r.content into v_body from net._http_response r
     where r.status_code = 200 and encode(extensions.digest(convert_to(r.content, 'UTF8'), 'sha256'), 'hex') = f.sha limit 1;
    if v_body is null then raise exception '% has not arrived, or is not the file that was reviewed. Nothing was changed.', f.name; end if;
    execute v_body;
    insert into supabase_migrations.schema_migrations (version, name, statements) values (f.version, f.name, array[v_body]);
  end loop;
end $together$;`)
