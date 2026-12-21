import React, { useState } from 'react';
import { Building2, Eye, EyeOff, MapPin, ShieldCheck, User, X } from 'lucide-react';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { ROLE_DEFINITIONS } from '../services/rbacService';
import {
  generateSalt,
  getPasswordStrength,
  hashPassword,
  verifyPasswordHash,
} from '../utils/passwordUtils';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';

interface MyProfileModalProps {
  onClose: () => void;
}

export function MyProfileModal({ onClose }: MyProfileModalProps) {
  const { db, currentUser, updateOwnProfile } = useAppDatabase();

  const [fullName, setFullName] = useState(currentUser?.fullName ?? '');
  const [email, setEmail] = useState(currentUser?.email ?? '');
  const [phoneNumber, setPhoneNumber] = useState(currentUser?.phoneNumber ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!currentUser) return null;

  const roleDef = ROLE_DEFINITIONS[currentUser.role];
  const school = db.schools.find((s) => s.id === currentUser.schoolId);
  const hasExistingPassword = Boolean(currentUser.passwordHash && currentUser.passwordSalt);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanName) {
      setError('Enter your full name.');
      return;
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    const cleanPhone = phoneNumber.trim();
    if (currentUser.role === 'teacher' && cleanPhone.replace(/\D/g, '').length < 7) {
      setError('Enter a valid phone number (used for password recovery).');
      return;
    }
    if (
      db.users.some(
        (u) => u.id !== currentUser.id && u.email.toLowerCase() === cleanEmail
      )
    ) {
      setError('That email address is already used by another account.');
      return;
    }

    const wantsPasswordChange = newPassword.length > 0 || confirmPassword.length > 0;
    if (wantsPasswordChange) {
      if (hasExistingPassword) {
        if (!currentPassword) {
          setError('Enter your current password to set a new password.');
          return;
        }
        const ok = await verifyPasswordHash(
          currentPassword,
          currentUser.passwordSalt!,
          currentUser.passwordHash!
        );
        if (!ok) {
          setError('Current password is incorrect.');
          return;
        }
      }
      const strength = getPasswordStrength(newPassword);
      if (newPassword.length < 8 || strength.score < 2) {
        setError('Use at least 8 characters mixing letters, numbers, or symbols.');
        return;
      }
      if (newPassword !== confirmPassword) {
        setError('New passwords do not match.');
        return;
      }
      if (hasExistingPassword) {
        const sameAsCurrent = await verifyPasswordHash(
          newPassword,
          currentUser.passwordSalt!,
          currentUser.passwordHash!
        );
        if (sameAsCurrent) {
          setError('Choose a new password different from your current password.');
          return;
        }
      }
    }

    setSaving(true);
    try {
      const patch: {
        fullName: string;
        email: string;
        phoneNumber?: string;
        passwordHash?: string;
        passwordSalt?: string;
      } = {
        fullName: cleanName,
        email: cleanEmail,
        phoneNumber: phoneNumber.trim() || undefined,
      };
      if (wantsPasswordChange) {
        const salt = generateSalt();
        patch.passwordSalt = salt;
        patch.passwordHash = await hashPassword(newPassword, salt);
      }
      if (updateOwnProfile(patch)) {
        onClose();
      }
    } catch {
      setError('Could not save your profile details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="my-profile-title"
    >
      <div className="w-full max-w-md my-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-blue-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <User className="w-4 h-4 text-blue-200 shrink-0" />
            <h2 id="my-profile-title" className="text-base font-bold truncate">
              My Profile
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white"
            aria-label="Close my profile modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1">
            <p className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              {roleDef.label}
            </p>
            {school ? (
              <p className="text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                {school.name} ({school.code})
              </p>
            ) : currentUser.district || currentUser.province ? (
              <p className="text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                {[currentUser.district, currentUser.province].filter(Boolean).join(', ')}
              </p>
            ) : (
              <p className="text-slate-500">{roleDef.scope}</p>
            )}
          </div>

          <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900 px-3.5 py-2.5 text-[11px] text-blue-900 dark:text-blue-200 leading-relaxed">
            <strong>Guidance:</strong> Keep your name accurate for reports, and verify your email and phone number since they are used for sign-in and password recovery. Leave the password fields blank to keep your current password.
          </div>

          <div className="space-y-3 text-xs">
            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Full Name
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <span className="mt-1 block text-[11px] font-normal text-slate-500">
                Shown on school records, mark sheets, and reports.
              </span>
            </label>

            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Email Address
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <span className="mt-1 block text-[11px] font-normal text-slate-500">
                Used for login. If updated, sign in with this new email next time.
              </span>
            </label>

            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              {currentUser.role === 'teacher' ? 'Phone Number' : 'Phone Number (optional)'}
              <input
                type="tel"
                required={currentUser.role === 'teacher'}
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                autoComplete="tel"
                className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <span className="mt-1 block text-[11px] font-normal text-slate-500">
                Used to verify your identity during password reset.
              </span>
            </label>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3 text-xs">
            <div>
              <p className="font-bold text-slate-800 dark:text-slate-200">
                Change Password (optional)
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Use 8+ characters mixing letters, numbers, or symbols. Avoid reusing an old password.
              </p>
            </div>

            {hasExistingPassword && (
              <label className="block font-semibold text-slate-700 dark:text-slate-300">
                Current Password
                <div className="relative mt-1">
                  <input
                    type={showCurrent ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                    className="w-full min-h-[40px] pl-3 pr-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                  >
                    {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>
            )}

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300">
                New Password
                <div className="relative mt-1">
                  <input
                    type={showNew ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    className="w-full min-h-[40px] pl-3 pr-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showNew ? 'Hide new password' : 'Show new password'}
                  >
                    {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>
              <PasswordStrengthMeter password={newPassword} />
            </div>

            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Confirm New Password
              <input
                type={showNew ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
          </div>

          {error && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] px-5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
