// Approved fresh start using a new database/storage/queue; previous data is preserved for recovery.
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parse } from 'dotenv';
const original = await readFile('.env', 'utf8'),
  configuration = parse(original);
const stamp = Date.now(),
  database = `forge_fresh_${stamp}`,
  folder = resolve('.local', `workspaces-${stamp}`),
  redisDatabase = '9';
let switched = false;
function command(program, args, options = {}) {
  const r = spawnSync(program, args, { stdio: 'inherit', ...options });
  if (r.status) throw new Error('Deployment operation failed: ' + program);
}
const compose = (...args) => command('docker', ['compose', '--profile', 'app', ...args]);
try {
  command(process.execPath, ['scripts/rework-snapshot.mjs'], {
    env: { ...process.env, REWORK_KEEP_STOPPED: '1' },
  });
  const verification = JSON.parse(
    await readFile('.local/recovery-backups/verified-pre-rework.json', 'utf8'),
  );
  if (!verification.databaseRestored || !verification.filesRestored)
    throw new Error('Verified backup is required.');
  compose('stop', 'web', 'api', 'worker');
  command('docker', [
    'compose',
    'exec',
    '-T',
    'postgres',
    'createdb',
    '-U',
    configuration.POSTGRES_USER,
    database,
  ]);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const db = new URL(configuration.DATABASE_URL);
  db.pathname = '/' + database;
  const redis = new URL(configuration.REDIS_URL);
  redis.pathname = '/' + redisDatabase;
  const patch = {
    FORGE_VERSION: '0.2.0',
    POSTGRES_DB: database,
    DATABASE_URL: db.toString(),
    REDIS_DATABASE: redisDatabase,
    REDIS_URL: redis.toString(),
    WORKSPACE_STORAGE_ROOT: folder,
    WORKFLOW_QUEUE: 'forge-execution-' + stamp,
  };
  let updated = original;
  for (const [key, value] of Object.entries(patch)) {
    const pattern = new RegExp('^' + key + '=.*$', 'm');
    updated = pattern.test(updated)
      ? updated.replace(pattern, () => `${key}=${value}`)
      : updated + `\n${key}=${value}\n`;
  }
  await writeFile(resolve('.local/recovery-backups', `environment-before-${stamp}.env`), original, {
    mode: 0o600,
  });
  await writeFile('.env', updated, { mode: 0o600 });
  switched = true;
  compose('up', '-d', '--no-build', '--wait');
  const bootstrap = await (await fetch('http://127.0.0.1:4301/api/v1/system/bootstrap')).json();
  if (bootstrap.initialized !== false)
    throw new Error('Fresh installation unexpectedly contains Neural Forge logins.');
  const health = await (await fetch('http://127.0.0.1:4301/api/v1/system/health')).json();
  if (!health.database || !health.redis || !health.worker)
    throw new Error('Fresh installation health check failed.');
  await writeFile(
    '.local/recovery-backups/rework-deployment.json',
    JSON.stringify(
      {
        deployedAt: new Date().toISOString(),
        version: '0.2.0',
        newDatabase: database,
        newStorage: folder,
        previousDatabase: configuration.POSTGRES_DB,
        previousStorage: configuration.WORKSPACE_STORAGE_ROOT,
        verifiedBackup: verification.archive,
        health,
      },
      null,
      2,
    ),
    { mode: 0o600 },
  );
  console.log('Redesigned app deployed at http://localhost:4300. Fresh signup is ready.');
  console.log(
    'Previous database and storage are preserved, alongside the verified encrypted backup.',
  );
} catch (error) {
  if (switched) await writeFile('.env', original, { mode: 0o600 });
  try {
    compose('up', '-d', '--no-build', '--wait');
  } catch {}
  throw error;
}
