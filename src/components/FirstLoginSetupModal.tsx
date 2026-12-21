import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff, ShieldCheck, X } from 'lucide-react';
import type { UserAccount } from '../types';
import { useAppDatabase } from '../hooks/useAppDatabase';
import {
  generateSalt,
  getPasswordStrength,
  hashPassword,
  isInitialDefaultAdminPassword,
  verifyPasswordHash,
} from '../utils/passwordUtils';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';

interface FirstLoginSetupModalProps {
  mode?: 'first_login' | 'manage';
  onClose?: () => void;
}

export function FirstLoginSetupModal({
  mode = 'first_login',
  onClose,
}: FirstLoginSetupModalProps) {
  const { db, currentUser, upsertUser, logout } = useAppDatabase();

  const isMandatory = mode === 'first_login';
  const isNewAdminProfile = isMandatory && currentUser?.role === 'system_admin';
  const isTeacherFirstLogin = isMandatory && currentUser?.role === 'teacher';

  const [fullName, setFullName] = useState(isNewAdminProfile ? '' : (currentUser?.fullName ?? ''));
  const [email, setEmail] = useState(isNewAdminProfile ? '' : (currentUser?.email ?? ''));
  const [phoneNumber, setPhoneNumber] = useState(
    isNewAdminProfile ? '' : (currentUser?.phoneNumber ?? '')
  );
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!currentUser) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!fullName.trim()) {
      setError('Enter your full name.');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (
      db.users.some((u) => u.id !== currentUser.id && u.email.toLowerCase() === cleanEmail)
    ) {
      setError('That email address is already used by another account.');
      return;
    }

    const cleanPhone = phoneNumber.trim();
    if (isTeacherFirstLogin && cleanPhone.replace(/\D/g, '').length < 7) {
      setError('Enter a valid phone number (used for password recovery).');
      return;
    }

    if (isMandatory || newPassword.length > 0 || confirmPassword.length > 0) {
      const strength = getPasswordStrength(newPassword);
      if (newPassword.length < 8 || strength.score < 2) {
        setError('Choose a stronger password (8+ chars, mixing letters, numbers, or symbols).');
        return;
      }
      if (newPassword !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      const stillDefault = await isInitialDefaultAdminPassword(newPassword);
      if (stillDefault) {
        setError('Choose a password different from the default password.');
        return;
      }
      if (currentUser.passwordHash && currentUser.passwordSalt) {
        const reusedTemp = await verifyPasswordHash(
          newPassword,
          currentUser.passwordSalt,
          currentUser.passwordHash
        );
        if (reusedTemp) {
          setError('Choose a new password different from your first-time temporary password.');
          return;
        }
      }
    }

    setSaving(true);
    try {
      const updatedAdmin: UserAccount = {
        ...currentUser,
        fullName: fullName.trim(),
        email: cleanEmail,
        phoneNumber: phoneNumber.trim() || undefined,
        mustChangePassword: false,
      };
      if (newPassword) {
        const salt = generateSalt();
        updatedAdmin.passwordSalt = salt;
        updatedAdmin.passwordHash = await hashPassword(newPassword, salt);
      }
      const saved = upsertUser(updatedAdmin);
      if (saved) {
        onClose?.();
      }
    } catch {
      setError('Could not save your profile and password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-setup-title"
    >
      <div className="w-full max-w-md my-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 bg-blue-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-200 shrink-0" />
            <h2 id="admin-setup-title" className="text-base font-bold text-white">
              {isMandatory
                ? isNewAdminProfile
                  ? 'Create Your New Admin Profile'
                  : isTeacherFirstLogin
                  ? 'Complete Your Teacher Profile & Password'
                  : 'Set Your New Password'
                : 'Profile & Password'}
            </h2>
          </div>
          {!isMandatory && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {isNewAdminProfile && (
            <p className="text-xs text-slate-600 dark:text-slate-400 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-lg px-3 py-2.5 leading-relaxed">
              Signed in with the default account. Enter your real name, email, phone number, and a strong new password to create your System Admin profile.
            </p>
          )}
          {isTeacherFirstLogin && (
            <div className="text-xs text-blue-950 dark:text-blue-200 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-lg px-3.5 py-3 space-y-1 leading-relaxed">
              <p className="font-bold">Welcome! Complete these quick steps to activate your account:</p>
              <ol className="list-decimal list-inside space-y-0.5 text-[11px] text-blue-900 dark:text-blue-300">
                <li>Confirm or update your full name, email address, and phone number.</li>
                <li>Replace your system-generated temporary password with a personal password.</li>
                <li>You can update your profile anytime later from <strong>My Profile</strong>.</li>
              </ol>
            </div>
          )}
          {!isNewAdminProfile && !isTeacherFirstLogin && isMandatory && (
            <p className="text-xs text-slate-600 dark:text-slate-400 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-lg px-3 py-2.5 leading-relaxed">
              You signed in with a temporary password. Confirm your profile details and choose a new strong password to continue.
            </p>
          )}
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Full Name
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {isTeacherFirstLogin && (
              <span className="mt-1 block text-[11px] font-normal text-slate-500">
                Displayed on mark sheets, reports, and class assignments.
              </span>
            )}
          </label>

          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Email
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              className="mt-1 w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {isTeacherFirstLogin && (
              <span className="mt-1 block text-[11px] font-normal text-slate-500">
                Used to sign in. If you change it, use the updated email next time.
              </span>
            )}
          </label>

          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            {isTeacherFirstLogin ? 'Phone Number (for password recovery)' : 'Phone Number (optional, for password recovery)'}
            <input
              type="tel"
              required={isTeacherFirstLogin}
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              autoComplete="tel"
              className="mt-1 w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </label>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {isMandatory ? 'New Password' : 'New Password (optional)'}
              <div className="relative mt-1">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required={isMandatory}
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
            Confirm Password
            <div className="relative mt-1">
              <input
                type={showConfirm ? 'text' : 'password'}
                required={isMandatory || newPassword.length > 0}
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

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            {isMandatory ? (
              <button
                type="button"
                onClick={() => logout('manual')}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
            )}

            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {saving
                ? 'Saving...'
                : isNewAdminProfile
                ? 'Create Profile & Open Dashboard'
                : isMandatory
                ? 'Save & Open Dashboard'
                : 'Save'}
              {!saving && isMandatory && <ArrowRight className="w-4 h-4" />}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
