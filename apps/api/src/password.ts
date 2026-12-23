import { randomBytes, scrypt, scryptSync, timingSafeEqual } from 'crypto';

const SCRYPT = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const KEY_LENGTH = 32;

export function hashPasswordSync(password: string): string {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}:${scryptSync(password, salt, KEY_LENGTH, SCRYPT).toString('base64')}`;
}

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, KEY_LENGTH, SCRYPT, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}:${(await derive(password, salt)).toString('base64')}`;
}

// Unknown accounts are checked against this, so they take as long as known ones.
const UNUSABLE_HASH = `${randomBytes(16).toString('base64')}:${randomBytes(KEY_LENGTH).toString('base64')}`;

export async function verifyPassword(password: string, stored: string | undefined): Promise<boolean> {
  const [salt, key] = (stored ?? UNUSABLE_HASH).split(':').map((part) => Buffer.from(part, 'base64'));
  const matches = timingSafeEqual(await derive(password, salt), key);
  return matches && stored !== undefined;
}
