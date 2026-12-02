import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const database = process.env.PGDATABASE || 'wbos';
if (['postgres','template0','template1'].includes(database)) throw Error('Choose the dedicated WBOS database.');
const folder = fileURLToPath(new URL('./migrations/', import.meta.url));
const windowsClient = 'C:/Program Files/PostgreSQL/19/bin/psql.exe';
const psql = process.env.PSQL || (existsSync(windowsClient) ? windowsClient : 'psql');
const files = readdirSync(folder).filter(name => /^\d{3}_[a-z_]+\.sql$/.test(name)).sort();
if (!files.length) throw Error('No migrations found.');
const sql = [
  "select pg_advisory_xact_lock(hashtextextended('wbos-schema-migrations',0));",
  'set local search_path = public, pg_catalog;',
  'create table if not exists public.wbos_migrations (version text primary key, sha256 text not null, applied_at timestamptz not null default now());'
];
for (const name of files) {
  const body = readFileSync(join(folder,name),'utf8').replace(/\r\n/g,'\n');
  const digest = createHash('sha256').update(body).digest('hex');
  sql.push(
    `do $$begin if exists(select from public.wbos_migrations where version='${name}' and sha256<>'${digest}') then raise exception 'Applied migration changed: ${name}'; end if; end$$;`,
    `select not exists(select from public.wbos_migrations where version='${name}') as pending \\gset`,
    '\\if :pending', body,
    `insert into public.wbos_migrations(version,sha256) values ('${name}','${digest}');`,
    '\\endif'
  );
}
sql.push('select version,applied_at from public.wbos_migrations order by version;');
const result = spawnSync(psql,['-X','-w','-v','ON_ERROR_STOP=1','--single-transaction','-h',process.env.PGHOST||'127.0.0.1',
  '-p',process.env.PGPORT||'5432','-U',process.env.PGUSER||'postgres','-d',database,'-f','-'],
  { input:sql.join('\n'), stdio:['pipe','inherit','inherit'] });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
