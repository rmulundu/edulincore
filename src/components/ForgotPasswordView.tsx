import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
} from 'lucide-react';
import type { UserAccount, UserRole } from '../types';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { useTheme } from '../hooks/useTheme';
import {
  buildPartialMatchChallenge,
  detectChannel,
  findUserByIdentifier,
  issueTemporaryPasswordChallenge,
  maskIdentifier,
  type OtpChannel,
  type PartialMatchChallenge,
  verifyPartialMatchChallenge,
  verifyTemporaryPasswordChallenge,
} from '../services/otpService';
import {
  generateSalt,
  getPasswordStrength,
  hashPassword,
  isInitialDefaultAdminPassword,
  normalizeTempPassword,
} from '../utils/passwordUtils';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';

type ResetStep =
  | 'identify'
  | 'verify_partial'
  | 'confirm_temp_reset'
  | 'enter_temp_password'
  | 'set_new_password'
  | 'save_and_login';

const PARTIAL_MAX_ATTEMPTS = 5;

const STEP_LABELS: { id: ResetStep; label: string }[] = [
  { id: 'identify', label: 'Find' },
  { id: 'verify_partial', label: 'Confirm' },
  { id: 'confirm_temp_reset', label: 'Reset' },
  { id: 'enter_temp_password', label: 'Code' },
  { id: 'set_new_password', label: 'New' },
];

interface ForgotPasswordViewProps {
  onGoLanding: () => void;
  onGoLogin: (role?: UserRole, email?: string) => void;
}

interface PasswordCredentialConstructor {
  new (data: { id: string; name?: string; password: string }): Credential;
}

function getPasswordCredentialCtor(): PasswordCredentialConstructor | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { PasswordCredential?: PasswordCredentialConstructor })
    .PasswordCredential;
  return typeof candidate === 'function' ? candidate : null;
}

export function ForgotPasswordView({ onGoLanding, onGoLogin }: ForgotPasswordViewProps) {
  const {
    db,
    sendFirebaseResetEmail,
    issueTemporaryPasswordReset,
    completeOtpPasswordReset,
    recordAuditEvent,
    notify,
  } = useAppDatabase();
  const { theme, toggleTheme } = useTheme();

  const [step, setStep] = useState<ResetStep>('identify');
  const [identifier, setIdentifier] = useState('');
  const [matchedUser, setMatchedUser] = useState<UserAccount | null>(null);
  const [partialChallenge, setPartialChallenge] = useState<PartialMatchChallenge | null>(null);
  const [partialInput, setPartialInput] = useState('');
  const [partialConfirmed, setPartialConfirmed] = useState(false);
  const [partialAttemptsLeft, setPartialAttemptsLeft] = useState(PARTIAL_MAX_ATTEMPTS);

  const [challengeId, setChallengeId] = useState('');
  const [issuedTempPassword, setIssuedTempPassword] = useState<string | null>(null);
  const [tempPasswordInput, setTempPasswordInput] = useState('');
  const [showTempInput, setShowTempInput] = useState(false);
  const [copiedTemp, setCopiedTemp] = useState(false);
  const [expiresAt, setExpiresAt] = useState<number>(0);
  const [nowTs, setNowTs] = useState<number>(() => Date.now());

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [resetRole, setResetRole] = useState<UserRole | undefined>(undefined);
  const [resetEmail, setResetEmail] = useState('');
  const [googleSaveState, setGoogleSaveState] = useState<'idle' | 'saved' | 'skipped' | 'fallback'>('idle');

  const [firebaseLinkSent, setFirebaseLinkSent] = useState(false);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Kept strictly in memory only during the final "Save to Google?" prompt and cleared immediately after
  const pendingCredentialPasswordRef = useRef<string | null>(null);
  const lastTempNormalizedRef = useRef<string>('');
  const partialInputRef = useRef<HTMLInputElement | null>(null);
  const tempInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      pendingCredentialPasswordRef.current = null;
      lastTempNormalizedRef.current = '';
    };
  }, []);

  useEffect(() => {
    if (step !== 'enter_temp_password') return;
    const timer = window.setInterval(() => setNowTs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [step]);

  const expirySeconds = Math.max(0, Math.ceil((expiresAt - nowTs) / 1000));
  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const clearTemporarySecrets = () => {
    setIssuedTempPassword(null);
    pendingCredentialPasswordRef.current = null;
    lastTempNormalizedRef.current = '';
  };

  const resetToIdentify = (errMessage?: string) => {
    clearTemporarySecrets();
    setStep('identify');
    setMatchedUser(null);
    setPartialChallenge(null);
    setPartialInput('');
    setPartialConfirmed(false);
    setPartialAttemptsLeft(PARTIAL_MAX_ATTEMPTS);
    setChallengeId('');
    setTempPasswordInput('');
    setNewPassword('');
    setConfirmPassword('');
    setCopiedTemp(false);
    setInfoNotice(null);
    setError(errMessage ?? null);
  };

  const setupPartialChallenge = async (user: UserAccount, channel: OtpChannel): Promise<boolean> => {
    const challenge = await buildPartialMatchChallenge(user, channel);
    if (!challenge) return false;
    setPartialChallenge(challenge);
    setPartialInput('');
    setPartialConfirmed(false);
    setPartialAttemptsLeft(PARTIAL_MAX_ATTEMPTS);
    window.setTimeout(() => partialInputRef.current?.focus(), 60);
    return true;
  };

  // Step 1: Identify registered account by email or phone number
  const handleIdentify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoNotice(null);
    setFirebaseLinkSent(false);

    const clean = identifier.trim();
    if (!clean) {
      setError('Enter your registered email address or phone number.');
      return;
    }

    const inputChannel = detectChannel(clean);
    if (inputChannel === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setError('Enter a valid email address.');
      return;
    }
    if (inputChannel === 'phone' && clean.replace(/\D/g, '').length < 9) {
      setError('Enter a valid registered phone number.');
      return;
    }

    setBusy(true);
    try {
      const user = findUserByIdentifier(db.users, clean);
      if (!user) {
        setError('No active account matches that email address or phone number.');
        return;
      }

      // Automatically choose the strongest confirmation channel:
      // if they typed email and have a registered phone, confirm the hidden phone digits;
      // if they typed phone, confirm the hidden email characters;
      // otherwise confirm the hidden characters of the email itself.
      const hasUsablePhone = Boolean(user.phoneNumber && user.phoneNumber.replace(/\D/g, '').length >= 5);
      const preferredChannel: OtpChannel =
        inputChannel === 'email' && hasUsablePhone ? 'phone' : 'email';

      const ok = await setupPartialChallenge(user, preferredChannel);
      if (!ok) {
        setError('This account does not have complete recovery details configured. Contact your School IT or System Admin.');
        return;
      }

      setMatchedUser(user);
      setStep('verify_partial');
      recordAuditEvent(
        'PASSWORD_RESET_STARTED',
        maskIdentifier(clean),
        `Started character-completion password reset verification via ${preferredChannel}.`,
        'info',
        { name: 'Password Recovery', role: user.role }
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchPartialChannel = async () => {
    if (!matchedUser || !partialChallenge) return;
    setError(null);
    const nextChannel: OtpChannel = partialChallenge.channel === 'email' ? 'phone' : 'email';
    const ok = await setupPartialChallenge(matchedUser, nextChannel);
    if (!ok) {
      setError(`No registered ${nextChannel === 'phone' ? 'phone number' : 'email address'} is saved on this account.`);
    }
  };

  const handleSendFirebaseEmailLink = async () => {
    setError(null);
    const clean = identifier.trim().toLowerCase();
    if (!clean.includes('@')) {
      setError('Enter your registered email address to receive a reset link.');
      return;
    }
    setBusy(true);
    try {
      const res = await sendFirebaseResetEmail(clean);
      if (!res.ok) {
        setError(res.error ?? 'Could not send reset email.');
        return;
      }
      setFirebaseLinkSent(true);
      setInfoNotice(
        `If ${maskIdentifier(clean)} is linked to Google/Firebase Auth, a reset link has been emailed.`
      );
    } finally {
      setBusy(false);
    }
  };

  // Step 2: Complete hidden characters and confirm
  const handleVerifyPartial = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!matchedUser || !partialChallenge) {
      resetToIdentify('Please look up your account first.');
      return;
    }
    if (!partialConfirmed) {
      setError('Tick the confirmation box to confirm these account details.');
      return;
    }

    const cleaned =
      partialChallenge.channel === 'phone'
        ? partialInput.replace(/\D/g, '')
        : partialInput.trim();

    if (cleaned.length !== partialChallenge.hiddenLength) {
      setError(
        `Enter all ${partialChallenge.hiddenLength} missing ${
          partialChallenge.channel === 'phone' ? 'digits' : 'characters'
        }.`
      );
      return;
    }

    setBusy(true);
    try {
      const valid = await verifyPartialMatchChallenge(partialChallenge, cleaned);
      if (!valid) {
        const remaining = partialAttemptsLeft - 1;
        setPartialAttemptsLeft(remaining);
        if (remaining <= 0) {
          resetToIdentify('Too many incorrect attempts. Please start again.');
          return;
        }
        setError(
          `Those ${partialChallenge.channel === 'phone' ? 'digits' : 'characters'} do not match. ${remaining} attempt${
            remaining === 1 ? '' : 's'
          } left.`
        );
        return;
      }

      setPartialInput('');
      setStep('confirm_temp_reset');
    } finally {
      setBusy(false);
    }
  };

  // Step 3: Confirm password change to short-time system-generated default password
  const handleConfirmTempReset = async () => {
    if (!matchedUser || !partialChallenge) {
      resetToIdentify('Please verify your account details first.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const { record, tempPassword, accountSalt, accountHash } =
        await issueTemporaryPasswordChallenge(matchedUser, partialChallenge.channel);

      const updated = issueTemporaryPasswordReset({
        userId: matchedUser.id,
        passwordSalt: accountSalt,
        passwordHash: accountHash,
      });

      if (!updated) {
        setError('Could not update account password. Verify the account is still active.');
        return;
      }

      lastTempNormalizedRef.current = normalizeTempPassword(tempPassword);
      setChallengeId(record.id);
      setIssuedTempPassword(tempPassword);
      setTempPasswordInput('');
      setCopiedTemp(false);
      setExpiresAt(record.expiresAt);
      setNowTs(Date.now());
      setInfoNotice('Success: your password has been set to a short-time system-generated password.');
      setStep('enter_temp_password');
      notify('Short-time password generated. Enter it below to continue.', 'success');
      window.setTimeout(() => tempInputRef.current?.focus(), 60);
    } finally {
      setBusy(false);
    }
  };

  const handleCopyTempPassword = async () => {
    if (!issuedTempPassword) return;
    try {
      await navigator.clipboard.writeText(issuedTempPassword);
      setCopiedTemp(true);
      notify('Short-time password copied.', 'info');
      window.setTimeout(() => setCopiedTemp(false), 2000);
    } catch {
      notify('Copy the password shown on screen manually.', 'warning');
    }
  };

  // Step 4: Verify the entered system-generated short-time password
  const handleVerifyTempPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!matchedUser || !challengeId) {
      resetToIdentify('Please request a short-time password first.');
      return;
    }

    setBusy(true);
    try {
      const res = await verifyTemporaryPasswordChallenge(
        matchedUser.id,
        tempPasswordInput,
        challengeId
      );
      if (!res.ok) {
        setError(res.error ?? 'Incorrect or expired short-time password.');
        if (res.expired || res.locked) {
          setIssuedTempPassword(null);
        }
        return;
      }

      setIssuedTempPassword(null);
      setTempPasswordInput('');
      setInfoNotice(null);
      setStep('set_new_password');
    } finally {
      setBusy(false);
    }
  };

  // Step 5: Save the permanent new password
  const handleSaveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!matchedUser || !challengeId) {
      resetToIdentify('Reset session expired. Please start again.');
      return;
    }

    const strength = getPasswordStrength(newPassword);
    if (newPassword.length < 8 || strength.score < 2) {
      setError('Use at least 8 characters mixing letters, numbers, or symbols.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (await isInitialDefaultAdminPassword(newPassword)) {
      setError('Choose a password different from the default password.');
      return;
    }
    if (
      lastTempNormalizedRef.current &&
      normalizeTempPassword(newPassword) === lastTempNormalizedRef.current
    ) {
      setError('Choose a new password different from the short-time password.');
      return;
    }

    setBusy(true);
    try {
      const salt = generateSalt();
      const hash = await hashPassword(newPassword, salt);
      const updatedUser = completeOtpPasswordReset({
        userId: matchedUser.id,
        passwordSalt: salt,
        passwordHash: hash,
        challengeId,
        gatewayDelivered: false,
        auditDetails: 'Completed password reset via verified short-time password.',
      });

      if (!updatedUser) {
        resetToIdentify('Reset session expired. Please start again.');
        return;
      }

      // Keep new password briefly in memory only for the optional "Save to Google?" prompt
      pendingCredentialPasswordRef.current = newPassword;
      lastTempNormalizedRef.current = '';
      setResetRole(updatedUser.role);
      setResetEmail(updatedUser.email);
      setNewPassword('');
      setConfirmPassword('');
      setGoogleSaveState('idle');
      setStep('save_and_login');
    } finally {
      setBusy(false);
    }
  };

  // Step 6: Save password to Google / browser Password Manager (Credential Management API)
  const handleSaveToGoogle = async () => {
    const pwd = pendingCredentialPasswordRef.current;
    const PasswordCredentialCtor = getPasswordCredentialCtor();
    const canStore =
      Boolean(pwd) &&
      Boolean(PasswordCredentialCtor) &&
      typeof navigator !== 'undefined' &&
      Boolean(navigator.credentials && typeof navigator.credentials.store === 'function');

    if (canStore && pwd && PasswordCredentialCtor) {
      try {
        const cred = new PasswordCredentialCtor({
          id: resetEmail,
          name: matchedUser?.fullName ?? resetEmail,
          password: pwd,
        });
        await navigator.credentials.store(cred);
        setGoogleSaveState('saved');
        notify('Password sent to your browser / Google Password Manager.', 'success');
      } catch {
        setGoogleSaveState('fallback');
        notify('Your browser will offer to save this password when you log in next.', 'info');
      } finally {
        pendingCredentialPasswordRef.current = null;
      }
      return;
    }

    pendingCredentialPasswordRef.current = null;
    setGoogleSaveState('fallback');
    notify('Your browser will offer to save this password when you log in next.', 'info');
  };

  const handleSkipSaveToGoogle = () => {
    pendingCredentialPasswordRef.current = null;
    setGoogleSaveState('skipped');
  };

  const handleProceedToLogin = () => {
    pendingCredentialPasswordRef.current = null;
    onGoLogin(resetRole, resetEmail);
  };

  const activeStepIdx = STEP_LABELS.findIndex((s) => s.id === step);
  const looksLikeEmail = identifier.includes('@');
  const canSwitchChannel = Boolean(
    matchedUser &&
      matchedUser.phoneNumber &&
      matchedUser.phoneNumber.replace(/\D/g, '').length >= 5 &&
      matchedUser.email.includes('@')
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="bg-white/95 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onGoLanding}
            className="flex items-center gap-2 shrink-0 text-left"
          >
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/edulincore_logs_094f07b9.png`}
              alt="Edulincore"
              className="w-7 h-7 object-contain"
            />
            <span className="text-base font-extrabold tracking-tight text-blue-900 dark:text-blue-300">
              Edulincore
            </span>
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              aria-label="Toggle light or dark mode"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onGoLanding}
              className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Home</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-7 space-y-5">
          {/* Progress indicator */}
          {step !== 'save_and_login' && (
            <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
              {STEP_LABELS.map((item, idx) => {
                const isDone = idx < activeStepIdx;
                const isActive = idx === activeStepIdx;
                return (
                  <React.Fragment key={item.id}>
                    <div className="flex flex-col items-center gap-1 shrink-0">
                      <span
                        className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-[11px] font-bold ${
                          isActive
                            ? 'bg-blue-700 text-white'
                            : isDone
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {isDone ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                      </span>
                      <span
                        className={
                          isActive
                            ? 'text-blue-700 dark:text-blue-300'
                            : isDone
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }
                      >
                        {item.label}
                      </span>
                    </div>
                    {idx < STEP_LABELS.length - 1 && (
                      <span
                        className={`flex-1 h-0.5 mb-4 rounded-full ${
                          idx < activeStepIdx
                            ? 'bg-emerald-500'
                            : 'bg-slate-200 dark:bg-slate-700'
                        }`}
                      />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          )}

          {/* STEP 1: Enter registered email or phone number */}
          {step === 'identify' && (
            <>
              <div className="text-center space-y-1">
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">Reset Password</h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Enter your registered email address or phone number to start recovery.
                </p>
              </div>

              <form onSubmit={handleIdentify} className="space-y-4">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Registered Email or Phone Number
                  <div className="relative mt-1.5">
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      autoComplete="username"
                      className="w-full min-h-[42px] pl-9 pr-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                      {detectChannel(identifier) === 'email' ? (
                        <Mail className="w-4 h-4" />
                      ) : (
                        <Smartphone className="w-4 h-4" />
                      )}
                    </span>
                  </div>
                </label>

                {error && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
                    {error}
                  </p>
                )}

                {firebaseLinkSent && infoNotice && (
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-lg px-3 py-2">
                    {infoNotice}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[44px] rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                >
                  {busy ? 'Checking Account...' : 'Continue'}
                </button>

                {looksLikeEmail && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSendFirebaseEmailLink()}
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Send Email Reset Link Instead
                  </button>
                )}
              </form>
            </>
          )}

          {/* STEP 2: Complete missing characters of email or phone & type to confirm */}
          {step === 'verify_partial' && partialChallenge && (
            <>
              <div className="text-center space-y-1">
                <div className="mx-auto w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 flex items-center justify-center">
                  {partialChallenge.channel === 'phone' ? (
                    <Smartphone className="w-5 h-5" />
                  ) : (
                    <Mail className="w-5 h-5" />
                  )}
                </div>
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                  Complete Your {partialChallenge.channel === 'phone' ? 'Phone Number' : 'Email'}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Type the {partialChallenge.hiddenLength} missing{' '}
                  {partialChallenge.channel === 'phone' ? 'digits' : 'characters'} to confirm this account.
                </p>
              </div>

              <form onSubmit={handleVerifyPartial} className="space-y-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-4 space-y-2.5">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 text-center">
                    {partialChallenge.displayPattern}
                  </div>
                  <div className="flex items-center justify-center gap-1 flex-wrap font-mono-num text-sm font-bold text-slate-900 dark:text-white">
                    <span className="px-2 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      {partialChallenge.prefix}
                    </span>
                    <input
                      ref={partialInputRef}
                      type="text"
                      inputMode={partialChallenge.channel === 'phone' ? 'numeric' : 'text'}
                      autoComplete="off"
                      maxLength={partialChallenge.hiddenLength}
                      value={partialInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setPartialInput(
                          partialChallenge.channel === 'phone'
                            ? raw.replace(/\D/g, '').slice(0, partialChallenge.hiddenLength)
                            : raw.replace(/\s/g, '').slice(0, partialChallenge.hiddenLength)
                        );
                      }}
                      aria-label={`Missing ${partialChallenge.hiddenLength} ${
                        partialChallenge.channel === 'phone' ? 'digits' : 'characters'
                      }`}
                      className={`${
                        partialChallenge.hiddenLength <= 2
                          ? 'w-14'
                          : partialChallenge.hiddenLength === 3
                          ? 'w-20'
                          : partialChallenge.hiddenLength === 4
                          ? 'w-24'
                          : 'w-28'
                      } min-h-[38px] px-2 text-center tracking-widest rounded-md border-2 border-blue-600 bg-white dark:bg-slate-950 text-blue-700 dark:text-blue-300 focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                    />
                    <span className="px-2 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      {partialChallenge.suffix}
                    </span>
                  </div>
                  <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
                    {partialInput.length}/{partialChallenge.hiddenLength}{' '}
                    {partialChallenge.channel === 'phone' ? 'digits' : 'characters'} entered
                  </p>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={partialConfirmed}
                    onChange={(e) => setPartialConfirmed(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
                  />
                  <span>
                    I confirm these completed {partialChallenge.channel === 'phone' ? 'phone' : 'email'} details belong to my account.
                  </span>
                </label>

                {error && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[44px] rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                >
                  {busy ? 'Verifying...' : 'Confirm & Continue'}
                </button>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => resetToIdentify()}
                    className="font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    Use different account
                  </button>
                  {canSwitchChannel && (
                    <button
                      type="button"
                      onClick={() => void handleSwitchPartialChannel()}
                      className="font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      Confirm with {partialChallenge.channel === 'phone' ? 'email' : 'phone'} instead
                    </button>
                  )}
                </div>
              </form>
            </>
          )}

          {/* STEP 3: Confirm reset to short-time default password */}
          {step === 'confirm_temp_reset' && matchedUser && (
            <>
              <div className="text-center space-y-1">
                <div className="mx-auto w-10 h-10 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                  Confirm Password Reset
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Identity confirmed for{' '}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {maskIdentifier(matchedUser.email)}
                  </span>
                  .
                </p>
              </div>

              <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-2 text-xs text-amber-900 dark:text-amber-200">
                <p className="font-semibold">
                  Reset password to a short-time system-generated default?
                </p>
                <p className="leading-relaxed">
                  Confirming replaces your current password with a temporary short-time password valid for 15 minutes. You will enter that generated password next and then choose your own permanent password.
                </p>
              </div>

              {error && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmTempReset()}
                className="w-full min-h-[44px] rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
              >
                {busy ? 'Generating Short-Time Password...' : 'Confirm Reset to Short-Time Password'}
              </button>

              <button
                type="button"
                onClick={() => resetToIdentify()}
                className="w-full text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Cancel
              </button>
            </>
          )}

          {/* STEP 4: Enter the system-generated short-time password */}
          {step === 'enter_temp_password' && (
            <>
              <div className="text-center space-y-1">
                <div className="mx-auto w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                  <Lock className="w-5 h-5" />
                </div>
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                  Enter Short-Time Password
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Your password has been set to a short-time system-generated password.
                </p>
              </div>

              {infoNotice && (
                <p className="text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-lg px-3 py-2">
                  {infoNotice}
                </p>
              )}

              {issuedTempPassword && expirySeconds > 0 && (
                <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-4 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-blue-800 dark:text-blue-200">
                    <span>System-Generated Password</span>
                    <span className="inline-flex items-center gap-1 font-mono-num">
                      <Clock className="w-3.5 h-3.5" />
                      {formatTimer(expirySeconds)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <code className="text-lg font-extrabold tracking-widest font-mono-num text-slate-900 dark:text-white">
                      {issuedTempPassword}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyTempPassword()}
                      className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100/60 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {copiedTemp ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedTemp ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <p className="text-[11px] text-blue-700 dark:text-blue-300">
                    Shown once for this session. Type or paste it below to unlock your new password screen.
                  </p>
                </div>
              )}

              <form onSubmit={handleVerifyTempPassword} className="space-y-4">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  System-Generated Short-Time Password
                  <div className="relative mt-1.5">
                    <input
                      ref={tempInputRef}
                      type={showTempInput ? 'text' : 'password'}
                      required
                      autoComplete="one-time-code"
                      value={tempPasswordInput}
                      onChange={(e) => setTempPasswordInput(e.target.value)}
                      className="w-full min-h-[42px] pl-3 pr-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num tracking-wider text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTempInput((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      aria-label={showTempInput ? 'Hide password' : 'Show password'}
                    >
                      {showTempInput ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                {expirySeconds === 0 && (
                  <p className="text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg px-3 py-2">
                    This short-time password has expired. Restart to generate a new one.
                  </p>
                )}

                {error && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy || expirySeconds === 0}
                  className="w-full min-h-[44px] rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                >
                  {busy ? 'Verifying...' : 'Verify Short-Time Password'}
                </button>

                <button
                  type="button"
                  onClick={() => resetToIdentify()}
                  className="w-full text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Request a new short-time password
                </button>
              </form>
            </>
          )}

          {/* STEP 5: Enter new permanent password */}
          {step === 'set_new_password' && matchedUser && (
            <>
              <div className="text-center space-y-1">
                <div className="mx-auto w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                  <KeyRound className="w-5 h-5" />
                </div>
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">Enter New Password</h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Short-time password verified for {maskIdentifier(matchedUser.email)}.
                </p>
              </div>

              <form onSubmit={handleSaveNewPassword} className="space-y-4">
                {/* Hidden username input helps browser/Google Password Manager pair this credential */}
                <input
                  type="text"
                  name="username"
                  autoComplete="username"
                  value={matchedUser.email}
                  readOnly
                  tabIndex={-1}
                  aria-hidden="true"
                  className="sr-only"
                />

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    New Password
                    <div className="relative mt-1.5">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        autoComplete="new-password"
                        className="w-full min-h-[42px] pl-3 pr-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </label>
                  <PasswordStrengthMeter password={newPassword} />
                </div>

                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Confirm New Password
                  <div className="relative mt-1.5">
                    <input
                      type={showConfirm ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                      className="w-full min-h-[42px] pl-3 pr-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                    >
                      {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                {error && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[44px] rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                >
                  {busy ? 'Saving...' : 'Save New Password'}
                </button>
              </form>
            </>
          )}

          {/* STEP 6: Save this password to Google? & Confirm next to Login */}
          {step === 'save_and_login' && (
            <div className="space-y-5 py-1">
              <div className="text-center space-y-1.5">
                <div className="mx-auto w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                  New Password Saved
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Account updated for{' '}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {resetEmail}
                  </span>
                  .
                </p>
              </div>

              {/* Save to Google Password Manager prompt */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                    <KeyRound className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  </div>
                  <div className="space-y-0.5">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      Save this password to Google?
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {googleSaveState === 'saved'
                        ? 'Save request sent to your browser / Google Password Manager.'
                        : googleSaveState === 'skipped'
                        ? 'Skipped saving. You can save it anytime in your browser settings.'
                        : googleSaveState === 'fallback'
                        ? 'Your browser will prompt to save this password to Google when you log in next.'
                        : 'Store this updated password securely in your browser and Google Password Manager.'}
                    </p>
                  </div>
                </div>

                {googleSaveState === 'idle' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSaveToGoogle()}
                      className="flex-1 min-h-[38px] px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      Save to Google
                    </button>
                    <button
                      type="button"
                      onClick={handleSkipSaveToGoogle}
                      className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      No, Thanks
                    </button>
                  </div>
                )}
              </div>

              {/* Next: Login confirmation */}
              <div className="space-y-2.5 text-center pt-1">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Do you want to log in now?
                </p>
                <button
                  type="button"
                  onClick={handleProceedToLogin}
                  className="w-full min-h-[44px] rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold transition-colors"
                >
                  Confirm & Continue to Login
                </button>
                <button
                  type="button"
                  onClick={onGoLanding}
                  className="w-full min-h-[36px] text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Return to Home Page
                </button>
              </div>
            </div>
          )}

          {step !== 'save_and_login' && (
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => {
                  clearTemporarySecrets();
                  onGoLogin();
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 underline underline-offset-2 hover:text-slate-900 dark:hover:text-white"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Login
              </button>
            </div>
          )}
        </div>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-4 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
        Edulincore © {new Date().getFullYear()}. All Rights Reserved. | Contact: 0977323918
      </footer>
    </div>
  );
}
