import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
export function sealWorkspaceBackup(payload: object, passphrase: string) {
  const text = JSON.stringify(payload, (_, value) =>
    typeof value === 'bigint' ? value.toString() : value,
  );
  if (Buffer.byteLength(text) > 50_000_000)
    throw new Error(
      'This workspace exceeds the 50 MB browser backup limit. Ask the local operator for a full installation backup.',
    );
  const salt = randomBytes(16),
    iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', scryptSync(passphrase, salt, 32), iv);
  const data = Buffer.concat([cipher.update(text), cipher.final()]);
  return {
    format: 'neural-forge-workspace',
    version: 2,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
}
export function openBackup(backup: any, passphrase: string) {
  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      scryptSync(passphrase, Buffer.from(backup.salt, 'base64'), 32),
      Buffer.from(backup.iv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(backup.tag, 'base64'));
    return JSON.parse(
      Buffer.concat([
        decipher.update(Buffer.from(backup.data, 'base64')),
        decipher.final(),
      ]).toString('utf8'),
    );
  } catch {
    throw new Error('This backup could not be decrypted. Check the passphrase and file.');
  }
}
