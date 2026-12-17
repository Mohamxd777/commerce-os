// Isolated local PostgreSQL lifecycle. Never connects to an existing cluster.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const local = path.join(root, '.local');
fs.mkdirSync(local, {
  recursive: true
});
const executable = name => {
  const filename = name + (process.platform === 'win32' ? '.exe' : '');
  if (process.env.PG_BIN) return path.join(process.env.PG_BIN, filename);
  if (process.platform === 'win32') {
    const base = path.join(process.env.ProgramFiles || 'C:/Program Files', 'PostgreSQL');
    if (fs.existsSync(base)) for (const version of fs.readdirSync(base).sort((a, b) => Number(b) - Number(a))) {
      const candidate = path.join(base, version, 'bin', filename);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return filename;
};
const run = (name, args, options = {}) => spawnSync(executable(name), args, {
  cwd: root,
  windowsHide: true,
  encoding: 'utf8',
  ...options
});
const cluster = path.join(local, 'postgres');
const envFile = path.join(root, '.env');
if (process.argv[2] === 'stop') {
  const result = run('pg_ctl', ['-D', cluster, 'stop', '-m', 'fast']);
  process.stdout.write(result.stdout || '');
  process.stderr.write(result.stderr || '');
  process.exit(result.status ?? 1);
}
if (!fs.existsSync(path.join(cluster, 'PG_VERSION'))) {
  const result = run('initdb', ['-D', cluster, '-U', 'commerce_os', '-A', 'trust', '--encoding=UTF8', '--locale=C']);
  if (result.status !== 0) throw new Error(result.stderr || 'Install PostgreSQL 15+ or set PG_BIN to its bin directory.');
}
const connection = ['-h', '127.0.0.1', '-p', '55432', '-U', 'commerce_os'];
// Only start our cluster. If the port belongs to another cluster, refuse it.
if (!fs.existsSync(path.join(cluster, 'postmaster.pid'))) {
  if (run('pg_isready', connection).status === 0) throw new Error('Port 55432 is already occupied; stop that service before starting the local database.');
  const log = fs.openSync(path.join(local, 'postgres.log'), 'a');
  const child = spawn(executable('postgres'), ['-D', cluster, '-p', '55432', '-h', '127.0.0.1'], {
    cwd: root,
    windowsHide: true,
    detached: true,
    stdio: ['ignore', log, log]
  });
  child.on('error', e => {
    process.stderr.write(e.message);
    process.exitCode = 1;
  });
  child.unref();
  fs.closeSync(log);
}
let ready = false;
for (let i = 0; i < 60; i++) {
  if (run('pg_isready', connection).status === 0) {
    ready = true;
    break;
  }
  await new Promise(resolve => setTimeout(resolve, 500));
}
if (!ready) throw new Error('PostgreSQL did not start. See .local/postgres.log.');
const identity = run('psql', [...connection, '-d', 'postgres', '-Atc', 'SHOW data_directory']);
if (identity.status !== 0 || path.resolve(identity.stdout.trim()).toLowerCase() !== cluster.toLowerCase()) throw new Error('The local port is not serving this workspace database.');
const exists = run('psql', [...connection, '-d', 'postgres', '-Atc', "SELECT 1 FROM pg_database WHERE datname='commerce_os'"]);
if (exists.stdout.trim() !== '1') {
  const result = run('createdb', [...connection, 'commerce_os']);
  if (result.status !== 0) throw new Error(result.stderr);
}
if (!fs.existsSync(envFile)) fs.writeFileSync(envFile, 'NODE_ENV=development\nPORT=4000\nCLIENT_ORIGIN=http://localhost:5173\nDATABASE_URL=postgresql://commerce_os@127.0.0.1:55432/commerce_os\nDATABASE_SSL=false\nLOCAL_DATA_DIR=' + path.join(local, 'images').replaceAll('\\', '/') + '\n');
console.log('Workspace PostgreSQL is ready on 127.0.0.1:55432. Run npm run db:migrate, then npm run dev.');
