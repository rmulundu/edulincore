export const DEFAULT_ADMIN_EMAIL = 'admin@edulincore.com';
export const INITIAL_ADMIN_SALT = 'edulincore_init_v1_admin_salt';
export const INITIAL_ADMIN_PASSWORD_HASH =
  '8cf5a596b579a980d75b02366d2e9b0603f0a65dcf886bd97439be6c2f3a82fd';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function generateSalt(byteLength = 16): string {
  const buf = new Uint8Array(byteLength);
  crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

export async function hashPassword(password: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export async function verifyPasswordHash(
  password: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  if (!password || !salt || !expectedHash) return false;
  const computed = await hashPassword(password, salt);
  return timingSafeEqualHex(computed, expectedHash);
}

export async function isInitialDefaultAdminPassword(password: string): Promise<boolean> {
  return verifyPasswordHash(password, INITIAL_ADMIN_SALT, INITIAL_ADMIN_PASSWORD_HASH);
}

export function generateStrongPassword(length = 12): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
  const buf = new Uint8Array(length);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => alphabet[b % alphabet.length]).join('');
}
