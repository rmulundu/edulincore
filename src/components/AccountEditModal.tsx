import React, { useState } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound, RefreshCw, X } from 'lucide-react';
import type { EducationTrack, UserAccount, UserRole } from '../types';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { isSchoolScopedRole, ROLE_DEFINITIONS } from '../services/rbacService';
import {
  generateSalt,
  generateStrongPassword,
  getPasswordStrength,
  hashPassword,
} from '../utils/passwordUtils';
import { copyTextToClipboard } from '../utils/portalRoutes';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';

interface AccountEditModalProps {
  user: UserAccount;
  onClose: () => void;
  allowedRoles?: UserRole[];
  lockedSchoolId?: number;
}

export function AccountEditModal({
  user,
  onClose,
  allowedRoles,
  lockedSchoolId,
}: AccountEditModalProps) {
  const { db, upsertUser, notify } = useAppDatabase();

  const roleChoices = allowedRoles ?? (Object.keys(ROLE_DEFINITIONS) as UserRole[]);

  const [fullName, setFullName] = useState(user.fullName);
  const [email, setEmail] = useState(user.email);
  const [phoneNumber, setPhoneNumber] = useState(user.phoneNumber ?? '');
  const [role, setRole] = useState<UserRole>(user.role);
  const [schoolId, setSchoolId] = useState<string>(
    String(lockedSchoolId ?? user.schoolId ?? '')
  );
  const [province, setProvince] = useState(user.province ?? '');
  const [district, setDistrict] = useState(user.district ?? '');
  const [levelFocus, setLevelFocus] = useState<EducationTrack | ''>(user.levelFocus ?? '');
  const [active, setActive] = useState(user.active);
  const [mustChangePassword, setMustChangePassword] = useState(user.mustChangePassword ?? false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const needsSchool = isSchoolScopedRole(role);
  const needsProvince = role === 'provincial_officer' || role === 'debs_officer';
  const needsDistrict = role === 'debs_officer';

  const handleGenerate = () => {
    const generated = generateStrongPassword(12);
    setNewPassword(generated);
    setConfirmPassword(generated);
    setShowPassword(true);
    setError(null);
  };

  const handleCopy = async () => {
    if (!newPassword) return;
    const ok = await copyTextToClipboard(newPassword);
    if (ok) {
      setCopied(true);
      notify('Password copied.', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!fullName.trim()) {
      setError('Enter a full name.');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (db.users.some((u) => u.id !== user.id && u.email.toLowerCase() === cleanEmail)) {
      setError(`Email "${cleanEmail}" is already assigned to another account.`);
      return;
    }

    const resolvedSchoolId = lockedSchoolId ?? (schoolId ? Number(schoolId) : undefined);
    if (needsSchool && !resolvedSchoolId) {
      setError('Select a registered school for this role.');
      return;
    }
    if (needsProvince && !province.trim()) {
      setError('Enter the assigned province.');
      return;
    }
    if (needsDistrict && !district.trim()) {
      setError('Enter the assigned district.');
      return;
    }

    if (newPassword || confirmPassword) {
      const strength = getPasswordStrength(newPassword);
      if (newPassword.length < 8 || strength.score < 2) {
        setError('Use at least 8 characters with a mix of letters, numbers, or symbols.');
        return;
      }
      if (newPassword !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    const matchedSchool = resolvedSchoolId
      ? db.schools.find((s) => s.id === resolvedSchoolId)
      : undefined;

    setSaving(true);
    try {
      const updated: UserAccount = {
        ...user,
        fullName: fullName.trim(),
        email: cleanEmail,
        phoneNumber: phoneNumber.trim() || undefined,
        role,
        schoolId: needsSchool ? resolvedSchoolId : undefined,
        province: needsSchool
          ? matchedSchool?.province ?? (province.trim() || undefined)
          : needsProvince
          ? province.trim()
          : undefined,
        district: needsSchool
          ? matchedSchool?.district ?? (district.trim() || undefined)
          : needsDistrict
          ? district.trim()
          : undefined,
        levelFocus: needsSchool && levelFocus ? levelFocus : undefined,
        active,
        mustChangePassword,
      };
      if (newPassword) {
        const salt = generateSalt();
        updated.passwordSalt = salt;
        updated.passwordHash = await hashPassword(newPassword, salt);
      }
      if (upsertUser(updated)) {
        onClose();
      }
    } catch {
      setError('Could not save account updates.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-account-title"
    >
      <div className="w-full max-w-lg my-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-blue-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <KeyRound className="w-4 h-4 text-blue-200 shrink-0" />
            <h2 id="edit-account-title" className="text-base font-bold truncate">
              Edit Account
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white"
            aria-label="Close edit account modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 sm:col-span-2">
              Full Name
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>

            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Email
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>

            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Phone
              <input
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>

            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 sm:col-span-2">
              Role
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {roleChoices.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_DEFINITIONS[r].label}
                  </option>
                ))}
              </select>
            </label>

            {needsSchool && !lockedSchoolId && (
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 sm:col-span-2">
                Assigned School
                <select
                  value={schoolId}
                  onChange={(e) => {
                    setSchoolId(e.target.value);
                    const s = db.schools.find((sch) => sch.id === Number(e.target.value));
                    if (s) {
                      setProvince(s.province);
                      setDistrict(s.district);
                    }
                  }}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">-- Select School --</option>
                  {db.schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </label>
            )}

            {needsSchool && (
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 sm:col-span-2">
                Track Focus (optional)
                <select
                  value={levelFocus}
                  onChange={(e) => setLevelFocus(e.target.value as EducationTrack | '')}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">All Tracks</option>
                  <option value="primary">Primary (CBC G1–6 · OBC G1–7)</option>
                  <option value="secondary">Secondary (CBC Forms 1–6 · OBC G10–12)</option>
                </select>
              </label>
            )}

            {needsProvince && (
              <label
                className={`block text-xs font-semibold text-slate-700 dark:text-slate-300 ${
                  needsDistrict ? '' : 'sm:col-span-2'
                }`}
              >
                Province
                <input
                  type="text"
                  required
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>
            )}

            {needsDistrict && (
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                District
                <input
                  type="text"
                  required
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Reset Password (optional)
              </span>
              <button
                type="button"
                onClick={handleGenerate}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline"
              >
                <RefreshCw className="w-3 h-3" />
                Generate
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                New Password
                <div className="relative mt-1">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    className="w-full min-h-[40px] pl-3 pr-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                    {newPassword && (
                      <button
                        type="button"
                        onClick={() => void handleCopy()}
                        className="p-1 text-emerald-600 hover:text-emerald-800"
                        aria-label="Copy generated password"
                      >
                        {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      </button>
                    )}
                  </div>
                </div>
              </label>
              <PasswordStrengthMeter password={newPassword} />
            </div>

            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Confirm Password
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
            <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="rounded border-slate-300 accent-blue-600"
              />
              Active
            </label>
            <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={mustChangePassword}
                onChange={(e) => setMustChangePassword(e.target.checked)}
                className="rounded border-slate-300 accent-blue-600"
              />
              Require change on next login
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
              {saving ? 'Saving...' : 'Save Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
