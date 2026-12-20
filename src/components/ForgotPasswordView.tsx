import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
} from 'lucide-react';
import type { UserRole } from '../types';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { useTheme } from '../hooks/useTheme';
import {
  detectChannel,
  maskIdentifier,
  OTP_LENGTH,
  OTP_RESEND_COOLDOWN_MS,
  requestPasswordResetOtp,
  verifyPasswordResetOtp,
} from '../services/otpService';
import {
  generateSalt,
  getPasswordStrength,
  hashPassword,
  isInitialDefaultAdminPassword,
} from '../utils/passwordUtils';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';

type ResetStep = 'request' | 'verify' | 'reset' | 'done';

interface ForgotPasswordViewProps {
  onGoLanding: () => void;
  onGoLogin: (role?: UserRole) => void;
}

export function ForgotPasswordView({ onGoLanding, onGoLogin }: ForgotPasswordViewProps) {
  const {
    db,
    sendFirebaseResetEmail,
    recordAuditEvent,
    completeOtpPasswordReset,
    notify,
  } = useAppDatabase();
  const { theme, toggleTheme } = useTheme();

  const [step, setStep] = useState<ResetStep>('request');
  const [identifier, setIdentifier] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [challengeId, setChallengeId] = useState('');
  const [maskedTarget, setMaskedTarget] = useState('');
  const [channel, setChannel] = useState<'email' | 'phone'>('email');
  const [gatewayDelivered, setGatewayDelivered] = useState(false);
  const [verifiedUserId, setVerifiedUserId] = useState<string | null>(null);
  const [resetRole, setResetRole] = useState<UserRole | undefined>(undefined);
  const [expiresAt, setExpiresAt] = useState<number>(0);
  const [resendAvailableAt, setResendAvailableAt] = useState<number>(0);
  const [nowTs, setNowTs] = useState<number>(() => Date.now());
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [firebaseLinkSent, setFirebaseLinkSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (step !== 'verify') return;
    const timer = window.setInterval(() => setNowTs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [step]);

  const expirySeconds = Math.max(0, Math.ceil((expiresAt - nowTs) / 1000));
  const resendSeconds = Math.max(0, Math.ceil((resendAvailableAt - nowTs) / 1000));
  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const handleRequestOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    setInfoNotice(null);
    setFirebaseLinkSent(false);

    const clean = identifier.trim();
    if (!clean) {
      setError('Enter your registered email address or phone number.');
      return;
    }
    const isEmail = clean.includes('@');
    if (isEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setError('Enter a valid email address.');
      return;
    }
    if (!isEmail && clean.replace(/\D/g, '').length < 9) {
      setError('Enter a valid registered phone number.');
      return;
    }

    setBusy(true);
    try {
      const result = await requestPasswordResetOtp(db.users, clean);
      if (!result.ok) {
        setError(result.message);
        return;
      }

      setChallengeId(result.challengeId);
      setMaskedTarget(result.maskedTarget);
      setChannel(result.channel);
      setGatewayDelivered(result.gatewayDelivered);
      setExpiresAt(result.expiresAt);
      const ts = Date.now();
      setNowTs(ts);
      setResendAvailableAt(ts + OTP_RESEND_COOLDOWN_MS);
      setOtpDigits(Array(OTP_LENGTH).fill(''));
      setInfoNotice(result.message);
      setStep('verify');

      recordAuditEvent(
        'PASSWORD_RESET_OTP_REQUESTED',
        result.maskedTarget,
        `Requested 6-digit password reset OTP via ${result.channel}.`,
        'info',
        { name: 'Password Recovery', role: 'student' }
      );
      notify(`OTP request created for ${result.maskedTarget}.`, 'success');
      window.setTimeout(() => otpInputRefs.current[0]?.focus(), 50);
    } finally {
      setBusy(false);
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

  const handleOtpChange = (index: number, rawValue: string) => {
    const digitsOnly = rawValue.replace(/\D/g, '');
    if (!digitsOnly) {
      const next = [...otpDigits];
      next[index] = '';
      setOtpDigits(next);
      return;
    }
    const next = [...otpDigits];
    const chars = digitsOnly.slice(0, OTP_LENGTH - index).split('');
    chars.forEach((ch, offset) => {
      next[index + offset] = ch;
    });
    setOtpDigits(next);
    const focusIndex = Math.min(OTP_LENGTH - 1, index + chars.length);
    otpInputRefs.current[focusIndex]?.focus();
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!pasted) return;
    e.preventDefault();
    const next = Array(OTP_LENGTH).fill('');
    pasted.split('').forEach((ch, idx) => {
      next[idx] = ch;
    });
    setOtpDigits(next);
    otpInputRefs.current[Math.min(OTP_LENGTH - 1, pasted.length - 1)]?.focus();
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const code = otpDigits.join('');
    if (code.length !== OTP_LENGTH) {
      setError('Enter the full 6-digit OTP code.');
      return;
    }

    setBusy(true);
    try {
      const res = await verifyPasswordResetOtp(
        db.users,
        identifier,
        code,
        challengeId,
        gatewayDelivered
      );
      if (!res.ok || !res.userId) {
        setError(res.error ?? 'Invalid or expired OTP code.');
        return;
      }
      setVerifiedUserId(res.userId);
      setChallengeId(res.challengeId ?? challengeId);
      setStep('reset');
      setInfoNotice(null);
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!verifiedUserId) {
      setError('Please verify your OTP code first.');
      setStep('request');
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

    setBusy(true);
    try {
      const salt = generateSalt();
      const hash = await hashPassword(newPassword, salt);
      const updatedUser = completeOtpPasswordReset({
        userId: verifiedUserId,
        passwordSalt: salt,
        passwordHash: hash,
        challengeId,
        gatewayDelivered,
      });
      if (!updatedUser) {
        setError('OTP verification expired. Request a new code to continue.');
        setStep('request');
        return;
      }
      setResetRole(updatedUser.role);
      setNewPassword('');
      setConfirmPassword('');
      setOtpDigits(Array(OTP_LENGTH).fill(''));
      setStep('done');
    } finally {
      setBusy(false);
    }
  };

  const looksLikeEmail = identifier.includes('@');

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
              className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Home</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm p-6 sm:p-7 space-y-5">
          {/* Step Indicator */}
          {step !== 'done' && (
            <div className="flex items-center justify-center gap-2 text-[11px] font-bold">
              {(['request', 'verify', 'reset'] as const).map((s, idx) => {
                const activeIdx = ['request', 'verify', 'reset'].indexOf(step);
                const isDone = idx < activeIdx;
                const isActive = idx === activeIdx;
                return (
                  <React.Fragment key={s}>
                    <span
                      className={`px-2.5 py-1 rounded-full ${
                        isActive
                          ? 'bg-blue-700 text-white'
                          : isDone
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                      }`}
                    >
                      {idx + 1}. {s === 'request' ? 'Account' : s === 'verify' ? 'OTP' : 'Password'}
                    </span>
                    {idx < 2 && <span className="h-px w-4 bg-slate-200 dark:bg-slate-700" />}
                  </React.Fragment>
                );
              })}
            </div>
          )}

          {step === 'request' && (
            <>
              <div className="text-center space-y-1">
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">Reset Password</h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Enter your registered email or phone number to receive a 6-digit OTP.
                </p>
              </div>

              <form onSubmit={handleRequestOtp} className="space-y-4">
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
                  className="w-full min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                >
                  {busy ? 'Sending OTP...' : 'Send OTP Code'}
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

          {step === 'verify' && (
            <>
              <div className="text-center space-y-1">
                <div className="mx-auto w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">Enter OTP Code</h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {channel === 'email' ? 'Email' : 'Phone'}:{' '}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {maskedTarget}
                  </span>
                </p>
              </div>

              {infoNotice && (
                <p className="text-xs text-blue-800 dark:text-blue-200 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-lg px-3 py-2.5 leading-relaxed">
                  {infoNotice}
                </p>
              )}

              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div className="flex items-center justify-between gap-2" role="group" aria-label="6-digit OTP code">
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        otpInputRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                      maxLength={OTP_LENGTH}
                      aria-label={`OTP digit ${idx + 1}`}
                      value={digit}
                      onChange={(e) => handleOtpChange(idx, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                      onPaste={handleOtpPaste}
                      className="w-11 h-12 sm:w-12 sm:h-13 text-center text-lg font-extrabold font-mono-num rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-900"
                    />
                  ))}
                </div>

                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1 font-mono-num">
                    <Clock className="w-3.5 h-3.5" />
                    {expirySeconds > 0 ? `Expires ${formatTimer(expirySeconds)}` : 'Code expired'}
                  </span>
                  <button
                    type="button"
                    disabled={resendSeconds > 0 || busy}
                    onClick={() => void handleRequestOtp()}
                    className="font-semibold text-blue-600 dark:text-blue-400 disabled:text-slate-400 hover:underline disabled:no-underline"
                  >
                    {resendSeconds > 0 ? `Resend in ${resendSeconds}s` : 'Resend OTP'}
                  </button>
                </div>

                {error && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy || expirySeconds === 0}
                  className="w-full min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                >
                  {busy ? 'Verifying...' : 'Verify OTP'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setStep('request');
                  }}
                  className="w-full text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Change email or phone number
                </button>
              </form>
            </>
          )}

          {step === 'reset' && (
            <>
              <div className="text-center space-y-1">
                <div className="mx-auto w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                  <KeyRound className="w-5 h-5" />
                </div>
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">Create New Password</h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  OTP verified for {maskedTarget}.
                </p>
              </div>

              <form onSubmit={handleResetPassword} className="space-y-4">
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
                  className="w-full min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                >
                  {busy ? 'Saving...' : 'Save New Password'}
                </button>
              </form>
            </>
          )}

          {step === 'done' && (
            <div className="text-center space-y-4 py-2">
              <div className="mx-auto w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                  Password Reset Complete
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sign in with your new password to access your portal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onGoLogin(resetRole)}
                className="w-full min-h-[44px] rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors"
              >
                Go to Sign In
              </button>
            </div>
          )}

          {step !== 'done' && (
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => onGoLogin()}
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
