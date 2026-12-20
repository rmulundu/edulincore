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

export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too Short' | 'Weak' | 'Fair' | 'Strong' | 'Very Strong';
  barColor: string;
  textColor: string;
  checks: {
    minLength: boolean;
    hasUpper: boolean;
    hasLower: boolean;
    hasNumber: boolean;
    hasSymbol: boolean;
  };
}

export function getPasswordStrength(password: string): PasswordStrength {
  const checks = {
    minLength: password.length >= 8,
    hasUpper: /[A-Z]/.test(password),
    hasLower: /[a-z]/.test(password),
    hasNumber: /\d/.test(password),
    hasSymbol: /[^A-Za-z0-9]/.test(password),
  };

  if (password.length === 0) {
    return {
      score: 0,
      label: 'Too Short',
      barColor: 'bg-slate-200 dark:bg-slate-700',
      textColor: 'text-slate-500 dark:text-slate-400',
      checks,
    };
  }

  let points = 0;
  if (password.length >= 8) points += 1;
  if (password.length >= 12) points += 1;
  if (checks.hasUpper && checks.hasLower) points += 1;
  if (checks.hasNumber) points += 1;
  if (checks.hasSymbol) points += 1;

  if (!checks.minLength || points <= 1) {
    return {
      score: 1,
      label: checks.minLength ? 'Weak' : 'Too Short',
      barColor: 'bg-red-500',
      textColor: 'text-red-600 dark:text-red-400',
      checks,
    };
  }
  if (points === 2) {
    return {
      score: 2,
      label: 'Fair',
      barColor: 'bg-amber-500',
      textColor: 'text-amber-600 dark:text-amber-400',
      checks,
    };
  }
  if (points === 3 || points === 4) {
    return {
      score: 3,
      label: 'Strong',
      barColor: 'bg-blue-600',
      textColor: 'text-blue-600 dark:text-blue-400',
      checks,
    };
  }
  return {
    score: 4,
    label: 'Very Strong',
    barColor: 'bg-emerald-600',
    textColor: 'text-emerald-600 dark:text-emerald-400',
    checks,
  };
}

