// Port Capabilio-ERP (schema + data) into Capabilio-fresh Postgres.
// Usage: node --env-file=.env.local scripts/erp-port.mts [--schema-only|--data-only]
// Reads FRESH_DATABASE_URL (.env.local) and the ERP's DATABASE_URL (Capabilio-ERP/apps/api/.env). Never prints either.
import { createRequire } from 'node:module'
import { readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const ERP = join(homedir(), 'Desktop/Capabilio-ERP')
const { Client } = createRequire(join(ERP, 'apps/api/'))('pg')
const SCHEMAS = ['platform','acad','adm','att','campus','docs','exam','fin','hostel','hr','library','perf','placement','reports','sis','transport']
const BATCH = 1000

const erpEnv = Object.fromEntries(readFileSync(join(ERP, 'apps/api/.env'), 'utf8').split('\n')
  .filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]))
const need = (v: string | undefined, n: string) => { if (!v) throw new Error(`${n} missing`); return v }
const ssl = { rejectUnauthorized: false }
const srcUrl = new URL(need(erpEnv.DATABASE_URL, 'ERP DATABASE_URL'))
if (process.env.ERP_READER_PW) { // temporary BYPASSRLS read-only role on the ERP project
  srcUrl.username = `port_reader.${srcUrl.username.split('.')[1] ?? ''}`.replace(/\.$/, '')
  srcUrl.password = process.env.ERP_READER_PW
}
const src = new Client({ connectionString: srcUrl.toString(), ssl })
const dst = new Client({ connectionString: need(process.env.FRESH_DATABASE_URL, 'FRESH_DATABASE_URL'), ssl })
const dataOnly = process.argv.includes('--data-only')
const schemaOnly = process.argv.includes('--schema-only')

async function schema() {
  const { rows } = await dst.query(`select 1 from pg_namespace where nspname='platform'`)
  if (rows.length) { console.log('schema: platform exists, skipping DDL'); return }
  const dir = join(ERP, 'packages/db/migrations')
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    await dst.query(readFileSync(join(dir, f), 'utf8'))
    console.log('applied', f)
  }
}

// Parent-before-child order from foreign keys among the ported tables.
async function orderedTables(): Promise<string[]> {
  const t = (await dst.query(`select table_schema||'.'||table_name n from information_schema.tables
    where table_type='BASE TABLE' and table_schema = any($1)`, [SCHEMAS])).rows.map((r: any) => r.n as string)
  const deps = new Map<string, Set<string>>(t.map((n: string) => [n, new Set<string>()]))
  const fk = await dst.query(`select cl.relnamespace::regnamespace||'.'||cl.relname c, pl.relnamespace::regnamespace||'.'||pl.relname p
    from pg_constraint k join pg_class cl on cl.oid=k.conrelid join pg_class pl on pl.oid=k.confrelid where k.contype='f'`)
  for (const { c, p } of fk.rows) if (c !== p && deps.has(c) && deps.has(p)) deps.get(c)!.add(p)
  const out: string[] = []; const seen = new Set<string>()
  const visit = (n: string) => { if (seen.has(n)) return; seen.add(n); deps.get(n)!.forEach(visit); out.push(n) }
  t.forEach(visit)
  return out
}

async function data() {
  await dst.query(`set session_replication_role = replica`) // skip audit hash-chain triggers; rows keep source hashes
  for (const name of await orderedTables()) {
    const [s, tb] = name.split('.')
    const cols = (await dst.query(`select column_name from information_schema.columns
      where table_schema=$1 and table_name=$2 and is_generated='NEVER' order by ordinal_position`, [s, tb])).rows.map((r: any) => `"${r.column_name}"`)
    const have = (await dst.query(`select count(*)::int n from ${s}."${tb}"`)).rows[0].n
    if (have > 0) { console.log(`${name}: ${have} rows already, skipped`); continue }
    let total = 0
    for (let off = 0; ; off += BATCH) {
      const r = await src.query(`select coalesce(jsonb_agg(to_jsonb(x)), '[]') j from
        (select ${cols.join(',')} from ${s}."${tb}" order by ctid limit ${BATCH} offset ${off}) x`)
      const rows = r.rows[0].j as unknown[]
      if (!rows.length) break
      await dst.query(`insert into ${s}."${tb}" (${cols.join(',')}) overriding system value
        select ${cols.join(',')} from jsonb_populate_recordset(null::${s}."${tb}", $1::jsonb)`, [JSON.stringify(rows)])
      total += rows.length
    }
    console.log(`${name}: ${total} rows`)
  }
  // identity/serial sequences continue after the copied ids
  const seqs = await dst.query(`select s.schemaname sch, s.sequencename seq, d.refobjid::regclass tbl, a.attname col
    from pg_sequences s join pg_class c on c.relname=s.sequencename and c.relnamespace=s.schemaname::regnamespace
    join pg_depend d on d.objid=c.oid and d.deptype in ('a','i') join pg_attribute a on a.attrelid=d.refobjid and a.attnum=d.refobjsubid
    where s.schemaname = any($1)`, [SCHEMAS])
  for (const q of seqs.rows) await dst.query(`select setval('${q.sch}."${q.seq}"', greatest(coalesce((select max("${q.col}") from ${q.tbl}),0),1))`)
  await dst.query(`set session_replication_role = origin`)
}

await src.connect(); await dst.connect()
try {
  if (!dataOnly) await schema()
  if (!schemaOnly) await data()
  console.log('done')
} finally { await src.end(); await dst.end() }
