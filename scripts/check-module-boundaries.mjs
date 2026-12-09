import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
async function files(root) {
  const result = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) result.push(...(await files(path)));
    else if (/\.(ts|tsx)$/.test(path) && !entry.name.endsWith('.test.ts')) result.push(path);
  }
  return result;
}
const failures = [];
for (const file of [
  ...(await files('apps/web/src')),
  ...(await files('apps/backend/src/ai')),
  ...(await files('packages/connectors/src/integrations')),
]) {
  const source = await readFile(file, 'utf8');
  const imports = [
    ...source.matchAll(
      /^\s*import\s+(?:type\s+)?(?:[^;]*?\bfrom\s*)?['"]([^'"]+)|\bimport\(\s*['"]([^'"]+)/gm,
    ),
  ].map((m) => m[1] || m[2]);
  for (const imported of imports) {
    if (file.startsWith('apps/web/') && /node:|backend\/|@prisma\//.test(imported))
      failures.push(`${file}: frontend imports server code ${imported}`);
    if (file.startsWith('apps/backend/src/ai/') && /\/workflows\/|\/connections\//.test(imported))
      failures.push(`${file}: AI actions import execution lifecycle ${imported}`);
    if (file.startsWith('packages/connectors/src/integrations/') && imported !== '@forge/contracts')
      failures.push(`${file}: operation metadata imports runtime code ${imported}`);
  }
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
} else console.log('Module dependency boundaries passed.');
