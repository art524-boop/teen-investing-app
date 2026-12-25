// Writes the SQL that applies one or more migrations as ONE transaction on the live database: all of them, or none.
//   node scripts/golive/together.mjs 066 067 068 069 --out <empty folder> [--commit <full sha>] [--size 20000]
// It writes numbered files and runs nothing. The migrations are long, so they are carried over in pieces: 00 makes a
// locked holding table, 01 to NN each put one piece in it, and "last" puts the pieces together, checks each file's
// fingerprint against the reviewed commit, runs them in order, records each under its own number, and removes the
// holding table. Nothing is fetched from anywhere, so the repository can be private.
// Run them in order, each as it is written. A piece that arrives changed is refused, and can be run again. Any error in
// "last" leaves the database exactly as it was, and "last" can be run again too.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const opt = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1] }
const stop = (why) => { console.error(why); process.exit(2) }
const commit = opt('--commit') ?? execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const out = opt('--out'), size = Number(opt('--size') ?? 20000)
if (!/^[0-9a-f]{40}$/.test(commit) || !args.length) stop('Give the migration numbers, such as 066 067 068 069')
if (!out) stop('Give an empty folder: --out <folder>')
if (!(size >= 1000)) stop('--size is the number of characters in a piece, at least 1000')
fs.mkdirSync(out, { recursive: true })
if (fs.readdirSync(out).length) stop(`${out} is not empty`)

const DIR = 'supabase/migrations'
const names = execFileSync('git', ['ls-tree', '--name-only', commit, `${DIR}/`], { encoding: 'utf8' }).split('\n').map((f) => path.basename(f))
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex')
/** Pieces of whole lines, so each reads as plain SQL. */
const cut = (body) => {
  const parts = ['']
  for (const line of body.split(/(?<=\n)/)) {
    if (parts.at(-1) && parts.at(-1).length + line.length > size) parts.push('')
    parts[parts.length - 1] += line
  }
  return parts
}
const files = args.map((n) => {
  const found = names.filter((f) => new RegExp(`^\\d{14}_${n}_[a-z0-9_]+\\.sql$`).test(f))
  if (found.length !== 1) stop(`There is no single migration ${n}`)
  // The copy in the commit, not the working folder: that is what was reviewed.
  const body = execFileSync('git', ['show', `${commit}:${DIR}/${found[0]}`], { encoding: 'utf8', maxBuffer: 1 << 26 })
  if (body.includes('$piece$')) stop(`${found[0]} uses the quote mark this script needs`)
  return { version: found[0].slice(0, 14), name: found[0].slice(15, -4), sha: sha(body), parts: cut(body) }
})

const write = (name, sql) => fs.writeFileSync(path.join(out, name), sql)
write('00-holding-table.sql', `-- A locked place for the pieces. Changes nothing else.
create table if not exists private.golive_pieces (version text not null, n integer not null, body text not null, primary key (version, n));
alter table private.golive_pieces enable row level security;
revoke all on private.golive_pieces from public, anon, authenticated, service_role;
`)
const pieces = files.flatMap((f) => f.parts.map((body, i) => ({ f, i, body })))
pieces.forEach(({ f, i, body }, k) => write(`${String(k + 1).padStart(2, '0')}-${f.name}-${i + 1}-of-${f.parts.length}.sql`, `do $carry$
declare b text := substr($piece$
${body}$piece$, 2);
begin
  if encode(extensions.digest(convert_to(b, 'UTF8'), 'sha256'), 'hex') <> '${sha(body)}' then raise exception 'This piece changed on the way. Nothing was saved. Run it again.'; end if;
  insert into private.golive_pieces values ('${f.version}', ${i + 1}, b) on conflict (version, n) do update set body = excluded.body;
end $carry$;
`))
write('last-check-and-run.sql', `-- All or nothing.
do $together$
declare f record; v_body text;
begin
  for f in select * from (values
${files.map((x, i) => `    (${i + 1}, '${x.version}', '${x.name}', '${x.sha}')`).join(',\n')}) t(n, version, name, sha) order by n
  loop
    if exists (select 1 from supabase_migrations.schema_migrations where version = f.version) then raise exception '% is already applied', f.name; end if;
    select string_agg(p.body, '' order by p.n) into v_body from private.golive_pieces p where p.version = f.version;
    if v_body is null or encode(extensions.digest(convert_to(v_body, 'UTF8'), 'sha256'), 'hex') <> f.sha then raise exception '% has a piece missing, or is not the file that was reviewed. Nothing was changed.', f.name; end if;
    execute v_body;
    insert into supabase_migrations.schema_migrations (version, name, statements) values (f.version, f.name, array[v_body]);
  end loop;
  drop table private.golive_pieces;
end $together$;
`)
console.log(`${pieces.length + 2} files in ${out}. Run them in the order of their names.`)
