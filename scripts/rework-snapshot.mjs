// Pause the old app, preserve its full state, and prove database/file restoration before reset.
import { spawnSync } from 'node:child_process';
import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { randomBytes, createCipheriv, createDecipheriv, scryptSync, createHash } from 'node:crypto';
import { parse } from 'dotenv';
const configuration = parse(await readFile('.env'));
const stamp = Date.now(),
  directory = resolve('.local/recovery-backups'),
  keyDirectory = resolve('.local/recovery-keys');
await mkdir(directory, { recursive: true, mode: 0o700 });
await mkdir(keyDirectory, { recursive: true, mode: 0o700 });
function docker(args, input) {
  const r = spawnSync('docker', args, { input, maxBuffer: 512 * 1024 * 1024 });
  if (r.status)
    throw new Error('Backup/restore operation failed: ' + r.stderr?.toString().slice(0, 500));
  return r.stdout;
}
const compose = (...args) => docker(['compose', '--profile', 'app', ...args]);
const database = `forge_restore_${randomBytes(4).toString('hex')}_test`,
  verifyFolder = resolve('.local/recovery-verify-' + stamp);
let created = false,
  paused = false;
try {
  compose('stop', 'api', 'worker');
  paused = true;
  const databaseData = compose(
    'exec',
    '-T',
    'postgres',
    'pg_dump',
    '-U',
    configuration.POSTGRES_USER,
    '-d',
    configuration.POSTGRES_DB,
    '--clean',
    '--if-exists',
  );
  const storage = resolve(configuration.WORKSPACE_STORAGE_ROOT || '.local/workspaces');
  const files = docker([
    'run',
    '--rm',
    '-v',
    `${storage}:/files:ro`,
    'postgres:17.6-alpine',
    'tar',
    '-C',
    '/files',
    '-czf',
    '-',
    '.',
  ]);
  const password = randomBytes(32).toString('hex'),
    salt = randomBytes(16),
    iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', scryptSync(password, salt, 32), iv);
  const payload = JSON.stringify({
    format: 1,
    database: databaseData.toString('base64'),
    files: files.toString('base64'),
    configuration,
  });
  const data = Buffer.concat([cipher.update(payload), cipher.final()]);
  const archive = join(directory, `pre-rework-${stamp}.json`),
    keyfile = join(keyDirectory, `pre-rework-${stamp}.txt`);
  await writeFile(
    archive,
    JSON.stringify({
      format: 'neural-forge-full',
      version: 2,
      salt: salt.toString('hex'),
      iv: iv.toString('hex'),
      tag: cipher.getAuthTag().toString('hex'),
      data: data.toString('base64'),
    }),
    { mode: 0o600 },
  );
  await writeFile(keyfile, password + '\n', { mode: 0o600 });
  // Verify from bytes read back off disk, not the still-resident input buffer.
  const saved = JSON.parse(await readFile(archive, 'utf8')),
    secret = (await readFile(keyfile, 'utf8')).trim();
  const decipher = createDecipheriv(
    'aes-256-gcm',
    scryptSync(secret, Buffer.from(saved.salt, 'hex'), 32),
    Buffer.from(saved.iv, 'hex'),
  );
  decipher.setAuthTag(Buffer.from(saved.tag, 'hex'));
  const recovered = JSON.parse(
    Buffer.concat([
      decipher.update(Buffer.from(saved.data, 'base64')),
      decipher.final(),
    ]).toString(),
  );
  compose('exec', '-T', 'postgres', 'createdb', '-U', configuration.POSTGRES_USER, database);
  created = true;
  docker(
    [
      'compose',
      'exec',
      '-T',
      'postgres',
      'psql',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      configuration.POSTGRES_USER,
      '-d',
      database,
    ],
    Buffer.from(recovered.database, 'base64'),
  );
  const countsSql =
    'SELECT (SELECT count(*) FROM "User"),(SELECT count(*) FROM "Workspace"),(SELECT count(*) FROM "Workflow"),(SELECT count(*) FROM "Connection");';
  const counts = (db) =>
    compose(
      'exec',
      '-T',
      'postgres',
      'psql',
      '-U',
      configuration.POSTGRES_USER,
      '-d',
      db,
      '-tAc',
      countsSql,
    )
      .toString()
      .trim();
  if (counts(database) !== counts(configuration.POSTGRES_DB))
    throw new Error('Restored database counts differ.');
  await mkdir(verifyFolder, { recursive: true, mode: 0o700 });
  docker(
    [
      'run',
      '--rm',
      '-i',
      '-v',
      `${verifyFolder}:/verify`,
      'postgres:17.6-alpine',
      'tar',
      '-C',
      '/verify',
      '-xzf',
      '-',
    ],
    Buffer.from(recovered.files, 'base64'),
  );
  async function inventory(root, prefix = '') {
    const entries = [];
    for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
      const name = join(prefix, entry.name);
      if (entry.isSymbolicLink()) throw new Error('Unexpected symbolic link in managed storage.');
      if (entry.isDirectory()) entries.push(...(await inventory(root, name)));
      else
        entries.push([
          name,
          createHash('sha256')
            .update(await readFile(join(root, name)))
            .digest('hex'),
        ]);
    }
    return entries.sort((a, b) => a[0].localeCompare(b[0]));
  }
  if (JSON.stringify(await inventory(storage)) !== JSON.stringify(await inventory(verifyFolder)))
    throw new Error('Restored files differ.');
  await writeFile(
    join(directory, 'verified-pre-rework.json'),
    JSON.stringify(
      {
        archive,
        keyfile,
        verifiedAt: new Date().toISOString(),
        databaseRestored: true,
        filesRestored: true,
      },
      null,
      2,
    ),
    { mode: 0o600 },
  );
  console.log(
    'Encrypted pre-rework backup verified through isolated database and file restoration.',
  );
  console.log('Backup: ' + archive);
  console.log('Recovery key stored separately under .local/recovery-keys; no key printed.');
} finally {
  if (created)
    compose(
      'exec',
      '-T',
      'postgres',
      'dropdb',
      '--force',
      '-U',
      configuration.POSTGRES_USER,
      database,
    );
  await rm(verifyFolder, { recursive: true, force: true });
  if (paused && process.env.REWORK_KEEP_STOPPED !== '1') compose('start', 'api', 'worker');
}
