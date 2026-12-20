import type { UserAccount } from '../types';
import { generateSalt, hashPassword, verifyPasswordHash } from '../utils/passwordUtils';

const OTP_STORAGE_KEY = 'edulincore_otp_challenges_v1';

export const OTP_LENGTH = 6;
export const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
export const OTP_MAX_ATTEMPTS = 5;

export type OtpChannel = 'email' | 'phone';

export interface OtpChallengeRecord {
  id: string;
  userId: string;
  maskedTarget: string;
  channel: OtpChannel;
  codeSalt: string;
  codeHash: string;
  createdAt: number;
  expiresAt: number;
  attemptsLeft: number;
  used: boolean;
  verifiedAt?: number;
  gatewayDelivered: boolean;
}

export interface RequestOtpResult {
  ok: boolean;
  challengeId: string;
  channel: OtpChannel;
  maskedTarget: string;
  expiresAt: number;
  gatewayDelivered: boolean;
  matchedUserId: string | null;
  message: string;
}

export interface VerifyOtpResult {
  ok: boolean;
  userId?: string;
  challengeId?: string;
  attemptsLeft?: number;
  expired?: boolean;
  locked?: boolean;
  error?: string;
}

export function getOtpGatewayBaseUrl(): string | null {
  const raw = (import.meta.env.VITE_OTP_API_BASE as string | undefined)?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function detectChannel(identifier: string): OtpChannel {
  return identifier.includes('@') ? 'email' : 'phone';
}

export function normalizePhoneDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  // Normalize Zambian country code (+260 / 260) and local leading 0
  if (digits.startsWith('260') && digits.length >= 12) {
    return `0${digits.slice(3)}`;
  }
  if (digits.length === 9 && /^[79]/.test(digits)) {
    return `0${digits}`;
  }
  return digits;
}

export function maskIdentifier(identifier: string): string {
  const clean = identifier.trim();
  if (clean.includes('@')) {
    const [local, domain] = clean.toLowerCase().split('@');
    if (!local || !domain) return '***';
    const prefix = local.slice(0, Math.min(2, local.length));
    return `${prefix}***@${domain}`;
  }
  const digits = clean.replace(/\D/g, '');
  if (digits.length < 5) return '***';
  return `${digits.slice(0, 3)}****${digits.slice(-3)}`;
}

export function findUserByIdentifier(users: UserAccount[], identifier: string): UserAccount | null {
  const clean = identifier.trim();
  if (!clean) return null;
  if (clean.includes('@')) {
    const needle = clean.toLowerCase();
    return users.find((u) => u.active && u.email.toLowerCase() === needle) ?? null;
  }
  const normalizedInput = normalizePhoneDigits(clean);
  if (!normalizedInput) return null;
  return (
    users.find((u) => {
      if (!u.active || !u.phoneNumber) return false;
      return normalizePhoneDigits(u.phoneNumber) === normalizedInput;
    }) ?? null
  );
}

/**
 * Generates a cryptographically strong 6-digit OTP without modulo bias.
 */
export function generateOtpCode(): string {
  const limit = 4_294_000_000;
  const buf = new Uint32Array(1);
  let value = 0;
  do {
    crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return String(value % 1_000_000).padStart(OTP_LENGTH, '0');
}

function loadChallenges(): OtpChallengeRecord[] {
  try {
    const raw = localStorage.getItem(OTP_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed.filter(
      (item): item is OtpChallengeRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as OtpChallengeRecord).id === 'string' &&
        typeof (item as OtpChallengeRecord).userId === 'string' &&
        typeof (item as OtpChallengeRecord).codeSalt === 'string' &&
        typeof (item as OtpChallengeRecord).codeHash === 'string' &&
        typeof (item as OtpChallengeRecord).expiresAt === 'number' &&
        now - (item as OtpChallengeRecord).expiresAt < 60 * 60 * 1000
    );
  } catch {
    return [];
  }
}

function saveChallenges(records: OtpChallengeRecord[]): void {
  try {
    localStorage.setItem(OTP_STORAGE_KEY, JSON.stringify(records.slice(0, 50)));
  } catch {
    // Ignore storage failures
  }
}

export function getActiveChallengeForUser(userId: string): OtpChallengeRecord | null {
  const now = Date.now();
  return (
    loadChallenges().find(
      (c) => c.userId === userId && !c.used && c.attemptsLeft > 0 && c.expiresAt > now
    ) ?? null
  );
}

/**
 * Creates a salted SHA-256 OTP challenge for a user account.
 * Returns the plaintext code ONLY for authenticated manager issuance (e.g. School IT/Admin).
 * Never pass the returned code to an unauthenticated screen.
 */
export async function issueOtpChallengeForUser(
  user: UserAccount,
  channelOverride?: OtpChannel,
  gatewayDelivered = false
): Promise<{ record: OtpChallengeRecord; code: string }> {
  const now = Date.now();
  const channel: OtpChannel = channelOverride ?? (user.phoneNumber ? 'phone' : 'email');
  const rawTarget = channel === 'phone' && user.phoneNumber ? user.phoneNumber : user.email;
  const code = generateOtpCode();
  const codeSalt = generateSalt();
  const codeHash = await hashPassword(code, codeSalt);

  const record: OtpChallengeRecord = {
    id: `otp_${now}_${generateSalt(4)}`,
    userId: user.id,
    maskedTarget: maskIdentifier(rawTarget),
    channel,
    codeSalt,
    codeHash,
    createdAt: now,
    expiresAt: now + OTP_EXPIRY_MS,
    attemptsLeft: OTP_MAX_ATTEMPTS,
    used: false,
    gatewayDelivered,
  };

  // Invalidate any previous unused OTP challenges for the same user
  const existing = loadChallenges().filter((c) => c.userId !== user.id || c.used);
  saveChallenges([record, ...existing]);

  return { record, code };
}

/**
 * Handles an unauthenticated password-reset OTP request by registered email or phone.
 * Anti-enumeration: always returns a masked confirmation without disclosing whether the account exists.
 * If VITE_OTP_API_BASE is configured, posts to the external HTTPS SMS/email gateway.
 */
export async function requestPasswordResetOtp(
  users: UserAccount[],
  identifier: string
): Promise<RequestOtpResult> {
  const clean = identifier.trim();
  const channel = detectChannel(clean);
  const maskedTarget = maskIdentifier(clean);
  const now = Date.now();
  const expiresAt = now + OTP_EXPIRY_MS;

  const gatewayBase = getOtpGatewayBaseUrl();
  const matched = findUserByIdentifier(users, clean);

  if (gatewayBase) {
    try {
      const response = await fetch(`${gatewayBase}/request-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: clean, channel }),
      });
      if (!response.ok) {
        return {
          ok: false,
          challengeId: '',
          channel,
          maskedTarget,
          expiresAt,
          gatewayDelivered: false,
          matchedUserId: null,
          message: 'Could not send OTP right now. Please try again shortly.',
        };
      }
      const data = (await response.json().catch(() => ({}))) as {
        challengeId?: string;
        expiresAt?: number;
        maskedTarget?: string;
      };
      return {
        ok: true,
        challengeId: data.challengeId ?? `ext_${now}`,
        channel,
        maskedTarget: data.maskedTarget ?? maskedTarget,
        expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : expiresAt,
        gatewayDelivered: true,
        matchedUserId: matched?.id ?? null,
        message: `A 6-digit OTP has been sent to ${data.maskedTarget ?? maskedTarget}.`,
      };
    } catch {
      return {
        ok: false,
        challengeId: '',
        channel,
        maskedTarget,
        expiresAt,
        gatewayDelivered: false,
        matchedUserId: null,
        message: 'Could not reach the OTP delivery service. Check your connection and try again.',
      };
    }
  }

  // No external SMS/email gateway configured: never expose a plaintext OTP to an unauthenticated caller.
  // If an active account matches and does not already have a fresh active OTP issued by a manager, create a hashed challenge.
  let challengeId = `req_${now}`;
  if (matched) {
    const existing = getActiveChallengeForUser(matched.id);
    if (existing) {
      challengeId = existing.id;
    } else {
      const created = await issueOtpChallengeForUser(matched, channel, false);
      challengeId = created.record.id;
    }
  }

  return {
    ok: true,
    challengeId,
    channel,
    maskedTarget,
    expiresAt,
    gatewayDelivered: false,
    matchedUserId: matched?.id ?? null,
    message:
      channel === 'email'
        ? `OTP request recorded for ${maskedTarget}. Enter your 6-digit code once received, or use the email reset link option.`
        : `OTP request recorded for ${maskedTarget}. Enter the 6-digit code sent via SMS or issued by your School IT / Admin.`,
  };
}

export async function verifyPasswordResetOtp(
  users: UserAccount[],
  identifier: string,
  otpCode: string,
  challengeId: string,
  gatewayDelivered: boolean
): Promise<VerifyOtpResult> {
  const cleanCode = otpCode.replace(/\D/g, '').slice(0, OTP_LENGTH);
  if (cleanCode.length !== OTP_LENGTH) {
    return { ok: false, error: 'Enter the full 6-digit OTP code.' };
  }

  const gatewayBase = getOtpGatewayBaseUrl();
  if (gatewayBase && gatewayDelivered) {
    try {
      const response = await fetch(`${gatewayBase}/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: identifier.trim(), otp: cleanCode, challengeId }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        userId?: string;
      };
      if (!response.ok || !data.ok) {
        return { ok: false, error: data.error ?? 'Invalid or expired OTP code.' };
      }
      const matched = findUserByIdentifier(users, identifier);
      return { ok: true, userId: data.userId ?? matched?.id, challengeId };
    } catch {
      return { ok: false, error: 'Could not verify OTP with the delivery service.' };
    }
  }

  const matched = findUserByIdentifier(users, identifier);
  if (!matched) {
    return { ok: false, error: 'Invalid or expired OTP code.' };
  }

  const records = loadChallenges();
  const idx = records.findIndex(
    (c) => c.userId === matched.id && !c.used
  );
  if (idx === -1) {
    return { ok: false, expired: true, error: 'No active OTP code found. Request a new code.' };
  }

  const record = records[idx];
  const now = Date.now();
  if (now >= record.expiresAt) {
    records[idx] = { ...record, used: true };
    saveChallenges(records);
    return { ok: false, expired: true, error: 'This OTP code has expired. Request a new code.' };
  }

  if (record.attemptsLeft <= 0) {
    records[idx] = { ...record, used: true };
    saveChallenges(records);
    return {
      ok: false,
      locked: true,
      attemptsLeft: 0,
      error: 'Too many invalid attempts. Request a new OTP code.',
    };
  }

  const valid = await verifyPasswordHash(cleanCode, record.codeSalt, record.codeHash);
  if (!valid) {
    const remaining = Math.max(0, record.attemptsLeft - 1);
    records[idx] = {
      ...record,
      attemptsLeft: remaining,
      used: remaining === 0,
    };
    saveChallenges(records);
    return {
      ok: false,
      attemptsLeft: remaining,
      locked: remaining === 0,
      error:
        remaining === 0
          ? 'Too many invalid attempts. Request a new OTP code.'
          : `Incorrect OTP code. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`,
    };
  }

  records[idx] = { ...record, verifiedAt: now };
  saveChallenges(records);
  return { ok: true, userId: matched.id, challengeId: record.id };
}

export function consumeVerifiedOtpChallenge(userId: string, challengeId?: string): boolean {
  const records = loadChallenges();
  const now = Date.now();
  const idx = records.findIndex(
    (c) =>
      c.userId === userId &&
      !c.used &&
      typeof c.verifiedAt === 'number' &&
      c.expiresAt > now &&
      (!challengeId || c.id === challengeId)
  );
  if (idx === -1) return false;
  records[idx] = { ...records[idx], used: true };
  saveChallenges(records);
  return true;
}
