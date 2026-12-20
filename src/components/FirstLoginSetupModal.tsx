import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type { UserAccount } from '../types';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { ROLE_DEFINITIONS } from '../services/rbacService';
import { CloudSyncCard } from './CloudSyncCard';
import {
  generateSalt,
  generateStrongPassword,
  hashPassword,
  isInitialDefaultAdminPassword,
} from '../utils/passwordUtils';
import { copyTextToClipboard } from '../utils/portalRoutes';

interface AccountDraft {
  id: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  newPassword: string;
  mustChangePassword: boolean;
  showPassword: boolean;
}

interface FirstLoginSetupModalProps {
  mode?: 'first_login' | 'manage';
  onBeforeSaveLocal?: () => void;
  onClose?: () => void;
}

export function FirstLoginSetupModal({
  mode = 'first_login',
  onBeforeSaveLocal,
  onClose,
}: FirstLoginSetupModalProps) {
  const { db, currentUser, firebaseUser, cloudSyncState, bulkUpdateUsers, notify, logout } = useAppDatabase();

  const staffAccounts = useMemo(
    () =>
      db.users.filter(
        (u) =>
          u.id !== currentUser?.id &&
          (u.role === 'provincial_officer' ||
            u.role === 'debs_officer' ||
            u.role === 'school_it' ||
            u.role === 'teacher')
      ),
    [db.users, currentUser?.id]
  );

  const [step, setStep] = useState<'admin' | 'accounts' | 'cloud_confirm'>('admin');
  const [adminFullName, setAdminFullName] = useState(currentUser?.fullName ?? '');
  const [adminEmail, setAdminEmail] = useState(currentUser?.email ?? '');
  const [adminPhone, setAdminPhone] = useState(currentUser?.phoneNumber ?? '');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [showAdminConfirm, setShowAdminConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [drafts, setDrafts] = useState<AccountDraft[]>(() =>
    staffAccounts.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      phoneNumber: u.phoneNumber ?? '',
      newPassword: '',
      mustChangePassword: u.mustChangePassword ?? false,
      showPassword: false,
    }))
  );

  if (!currentUser) return null;

  const isMandatory = mode === 'first_login';

  const updateDraft = (id: string, patch: Partial<AccountDraft>) => {
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const handleCopyGenerated = async (id: string, value: string) => {
    if (!value) return;
    const ok = await copyTextToClipboard(value);
    if (ok) {
      setCopiedId(id);
      notify('Generated password copied to clipboard.', 'success');
      window.setTimeout(() => setCopiedId(null), 2000);
    }
  };

  const handleNextStep = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!adminFullName.trim()) {
      setError('Please enter your full name.');
      return;
    }
    const emailTrimmed = adminEmail.trim();
    if (!emailTrimmed || !emailTrimmed.includes('@')) {
      setError('Please enter a valid official email address.');
      return;
    }

    if (isMandatory || adminPassword.length > 0 || adminConfirmPassword.length > 0) {
      if (adminPassword.length < 8) {
        setError('New administrator password must be at least 8 characters.');
        return;
      }
      if (adminPassword !== adminConfirmPassword) {
        setError('New password and confirmation do not match.');
        return;
      }
      const stillDefault = await isInitialDefaultAdminPassword(adminPassword);
      if (stillDefault) {
        setError('Please choose a new password different from the initial default password.');
        return;
      }
    }

    setStep('accounts');
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    for (const d of drafts) {
      if (!d.fullName.trim() || !d.email.trim() || !d.email.includes('@')) {
        setError(`Please provide a valid name and email for ${d.fullName || 'all listed accounts'}.`);
        return;
      }
      if (d.newPassword && d.newPassword.length < 8) {
        setError(`New password for ${d.fullName} must be at least 8 characters.`);
        return;
      }
    }

    setSaving(true);
    try {
      const updatedUsers: UserAccount[] = [];

      const adminPatch: UserAccount = {
        ...currentUser,
        fullName: adminFullName.trim(),
        email: adminEmail.trim().toLowerCase(),
        phoneNumber: adminPhone.trim() || undefined,
        mustChangePassword: false,
      };
      if (adminPassword) {
        const salt = generateSalt();
        adminPatch.passwordSalt = salt;
        adminPatch.passwordHash = await hashPassword(adminPassword, salt);
      }
      updatedUsers.push(adminPatch);

      let rotatedCount = 0;
      for (const d of drafts) {
        const orig = db.users.find((u) => u.id === d.id);
        if (!orig) continue;
        const next: UserAccount = {
          ...orig,
          fullName: d.fullName.trim(),
          email: d.email.trim().toLowerCase(),
          phoneNumber: d.phoneNumber.trim() || undefined,
          mustChangePassword: d.mustChangePassword,
        };
        if (d.newPassword) {
          const salt = generateSalt();
          next.passwordSalt = salt;
          next.passwordHash = await hashPassword(d.newPassword, salt);
          rotatedCount += 1;
        }
        updatedUsers.push(next);
      }

      if (!firebaseUser?.emailVerified) {
        onBeforeSaveLocal?.();
      }

      await bulkUpdateUsers(
        updatedUsers,
        isMandatory ? 'FIRST_LOGIN_SECURITY_SETUP' : 'SYSTEM_CREDENTIALS_UPDATED',
        `Updated admin profile and ${drafts.length} staff account(s); rotated ${rotatedCount + (adminPassword ? 1 : 0)} password hash(es).`
      );

      if (!firebaseUser?.emailVerified) {
        setStep('cloud_confirm');
        return;
      }

      onClose?.();
    } catch {
      setError('Could not save updated credentials. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="setup-wizard-title"
    >
      <div className="w-full max-w-3xl my-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-blue-900 text-white flex items-start justify-between gap-4 shrink-0">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-200">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{isMandatory ? 'First-Login Security Setup Required' : 'System Credentials & Profile Manager'}</span>
            </div>
            <h2 id="setup-wizard-title" className="text-lg sm:text-xl font-extrabold text-white">
              {step === 'admin' && 'Update Administrator Profile & Password'}
              {step === 'accounts' && 'Review & Rotate System Credentials'}
              {step === 'cloud_confirm' && 'Save Officially to Cloud Database'}
            </h2>
            <p className="text-xs text-blue-100/90">
              {step === 'admin' &&
                'Replace the initial default password and confirm your official System Admin profile details.'}
              {step === 'accounts' &&
                'Adjust profile details and assign new passwords for officer and school staff accounts.'}
              {step === 'cloud_confirm' &&
                'Your updates are saved on this device. Connect Google Cloud Sync to commit them officially to Firestore.'}
            </p>
          </div>
          {!isMandatory && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white"
              aria-label="Close setup wizard"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Step Indicator */}
        {step !== 'cloud_confirm' && (
          <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center gap-3 text-xs font-semibold shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 ${
                step === 'admin' ? 'text-blue-700 dark:text-blue-300' : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {step === 'accounts' ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <UserCheck className="w-4 h-4" />
              )}
              Admin Profile & Password
            </span>
            <span className="text-slate-300 dark:text-slate-700">/</span>
            <span
              className={`inline-flex items-center gap-1.5 ${
                step === 'accounts' ? 'text-blue-700 dark:text-blue-300' : 'text-slate-400'
              }`}
            >
              <KeyRound className="w-4 h-4" />
              All System Accounts ({drafts.length})
            </span>
          </div>
        )}

        {/* Body */}
        {step === 'admin' && (
          <form onSubmit={handleNextStep} className="p-6 space-y-5 overflow-y-auto">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 sm:col-span-2">
                Full Name
                <input
                  type="text"
                  required
                  value={adminFullName}
                  onChange={(e) => setAdminFullName(e.target.value)}
                  className="mt-1.5 w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Official Email Address
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  autoComplete="email"
                  className="mt-1.5 w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Phone Number
                <input
                  type="tel"
                  value={adminPhone}
                  onChange={(e) => setAdminPhone(e.target.value)}
                  autoComplete="tel"
                  className="mt-1.5 w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isMandatory ? 'New Administrator Password (min. 8 characters)' : 'New Password (leave blank to keep current)'}
                <div className="relative mt-1.5">
                  <input
                    type={showAdminPassword ? 'text' : 'password'}
                    required={isMandatory}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    autoComplete="new-password"
                    className="w-full min-h-[42px] pl-3 pr-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                  >
                    {showAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Confirm New Password
                <div className="relative mt-1.5">
                  <input
                    type={showAdminConfirm ? 'text' : 'password'}
                    required={isMandatory || adminPassword.length > 0}
                    value={adminConfirmPassword}
                    onChange={(e) => setAdminConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    className="w-full min-h-[42px] pl-3 pr-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminConfirm((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showAdminConfirm ? 'Hide confirm password' : 'Show confirm password'}
                  >
                    {showAdminConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>
            </div>

            {error && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              {isMandatory ? (
                <button
                  type="button"
                  onClick={logout}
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
                className="min-h-[42px] px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                Next: System Accounts
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}

        {step === 'accounts' && (
          <form onSubmit={handleSaveAll} className="p-6 space-y-4 overflow-y-auto">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Update any account profile below or assign a new password. Leave a password field blank if you do not want to rotate that account right now.
            </p>

            <div className="space-y-3">
              {drafts.map((d) => {
                const orig = db.users.find((u) => u.id === d.id);
                const roleLabel = orig ? ROLE_DEFINITIONS[orig.role].label : 'Staff';
                return (
                  <div
                    key={d.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-blue-900 dark:text-blue-300">{roleLabel}</span>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={d.mustChangePassword}
                          onChange={(e) => updateDraft(d.id, { mustChangePassword: e.target.checked })}
                          className="rounded border-slate-300 accent-blue-600"
                        />
                        Prompt change on next login
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Full Name
                        <input
                          type="text"
                          required
                          value={d.fullName}
                          onChange={(e) => updateDraft(d.id, { fullName: e.target.value })}
                          className="mt-1 w-full min-h-[38px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                      </label>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Email
                        <input
                          type="email"
                          required
                          value={d.email}
                          onChange={(e) => updateDraft(d.id, { email: e.target.value })}
                          className="mt-1 w-full min-h-[38px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                      </label>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Phone
                        <input
                          type="tel"
                          value={d.phoneNumber}
                          onChange={(e) => updateDraft(d.id, { phoneNumber: e.target.value })}
                          className="mt-1 w-full min-h-[38px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                      </label>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        New Password (optional)
                        <div className="relative mt-1">
                          <input
                            type={d.showPassword ? 'text' : 'password'}
                            value={d.newPassword}
                            onChange={(e) => updateDraft(d.id, { newPassword: e.target.value })}
                            autoComplete="new-password"
                            className="w-full min-h-[38px] pl-2.5 pr-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                          />
                          <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => updateDraft(d.id, { showPassword: !d.showPassword })}
                              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                              aria-label={d.showPassword ? 'Hide password' : 'Show password'}
                            >
                              {d.showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => updateDraft(d.id, { newPassword: generateStrongPassword(), showPassword: true })}
                              className="p-1 text-blue-600 dark:text-blue-400 hover:text-blue-800"
                              title="Generate strong password"
                              aria-label={`Generate password for ${d.fullName}`}
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                            {d.newPassword && (
                              <button
                                type="button"
                                onClick={() => void handleCopyGenerated(d.id, d.newPassword)}
                                className="p-1 text-emerald-600 hover:text-emerald-800"
                                title="Copy password"
                                aria-label={`Copy password for ${d.fullName}`}
                              >
                                {copiedId === d.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                              </button>
                            )}
                          </div>
                        </div>
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>

            {error && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setStep('admin')}
                className="min-h-[40px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>

              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] px-5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                {saving ? 'Saving Securely...' : 'Save & Update Database'}
              </button>
            </div>
          </form>
        )}

        {step === 'cloud_confirm' && (
          <div className="p-6 space-y-5 overflow-y-auto">
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <p className="font-bold text-emerald-900 dark:text-emerald-200">
                  Credentials and profile details updated locally
                </p>
                <p className="text-emerald-800 dark:text-emerald-300/90">
                  Connect Google Cloud Sync below and push your workspace so these changes are officially stored in Firebase Firestore across all devices.
                </p>
              </div>
            </div>

            <CloudSyncCard />

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {cloudSyncState === 'synced' ? 'Done — Open Dashboard' : 'Continue to Dashboard'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
