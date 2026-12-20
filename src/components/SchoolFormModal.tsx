import React, { useState } from 'react';
import { Building2, X } from 'lucide-react';
import type { School, SchoolLevel } from '../types';
import { useAppDatabase } from '../hooks/useAppDatabase';

interface SchoolFormModalProps {
  school?: School | null;
  onClose: () => void;
  onSaved?: (saved: School) => void;
}

const PRICING_PLANS: School['pricingPlan'][] = [
  'Starter Promotion',
  'First Plan',
  'Premium',
  'Annual Plan',
];

const PAYMENT_STATUSES: School['paymentStatus'][] = [
  'Paid',
  'Partially Paid',
  'Unpaid',
];

export function SchoolFormModal({ school, onClose, onSaved }: SchoolFormModalProps) {
  const { db, upsertSchool } = useAppDatabase();
  const isEditing = Boolean(school);

  const [name, setName] = useState(school?.name ?? '');
  const [code, setCode] = useState(school?.code ?? '');
  const [level, setLevel] = useState<SchoolLevel>(school?.level ?? 'Combined');
  const [district, setDistrict] = useState(school?.district ?? '');
  const [province, setProvince] = useState(school?.province ?? '');
  const [pricingPlan, setPricingPlan] = useState<School['pricingPlan']>(
    school?.pricingPlan ?? 'First Plan'
  );
  const [paymentStatus, setPaymentStatus] = useState<School['paymentStatus']>(
    school?.paymentStatus ?? 'Unpaid'
  );
  const [complianceScore, setComplianceScore] = useState(String(school?.complianceScore ?? 100));
  const [gradeSetupDone, setGradeSetupDone] = useState(school?.gradeSetupDone ?? true);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = name.trim();
    const cleanCode = code.trim();
    const cleanDistrict = district.trim();
    const cleanProvince = province.trim();

    if (!cleanName || !cleanCode) {
      setError('Enter both School Name and EMIS / Center Code.');
      return;
    }
    if (!cleanDistrict || !cleanProvince) {
      setError('Enter both District and Province.');
      return;
    }
    const duplicate = db.schools.some(
      (s) => s.code.toLowerCase() === cleanCode.toLowerCase() && s.id !== school?.id
    );
    if (duplicate) {
      setError(`EMIS / Center Code "${cleanCode}" is already registered.`);
      return;
    }

    const scoreNum = Number(complianceScore);
    const boundedScore = Number.isFinite(scoreNum)
      ? Math.max(0, Math.min(100, Math.round(scoreNum)))
      : 100;

    const saved: School = school
      ? {
          ...school,
          name: cleanName,
          code: cleanCode,
          level,
          district: cleanDistrict,
          province: cleanProvince,
          pricingPlan,
          paymentStatus,
          complianceScore: boundedScore,
          gradeSetupDone,
          lastSyncAt: new Date().toISOString(),
        }
      : {
          id: Math.max(100, ...db.schools.map((s) => s.id)) + 1,
          code: cleanCode,
          name: cleanName,
          level,
          district: cleanDistrict,
          province: cleanProvince,
          pricingPlan,
          paymentStatus,
          complianceScore: boundedScore,
          gradeSetupDone,
          lastSyncAt: new Date().toISOString(),
          syncStatus: 'Synced',
          studentCount: 0,
          teacherCount: 0,
        };

    upsertSchool(saved);
    onSaved?.(saved);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="school-form-title"
    >
      <div className="w-full max-w-lg my-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-blue-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Building2 className="w-4 h-4 text-blue-200 shrink-0" />
            <h2 id="school-form-title" className="text-base font-bold truncate">
              {isEditing ? 'Edit School Details' : 'Register New School'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white"
            aria-label="Close school form modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <label className="block font-semibold text-slate-700 dark:text-slate-300 sm:col-span-2">
              School Name
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>

            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              EMIS / Center Code
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>

            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Education Level
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value as SchoolLevel)}
                className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="Primary">Primary (CBC G1–6 · OBC G1–7)</option>
                <option value="Secondary">Secondary (CBC Forms 1–6 · OBC G10–12)</option>
                <option value="Combined">Combined Primary & Secondary</option>
              </select>
            </label>

            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              District
              <input
                type="text"
                required
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>

            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Province
              <input
                type="text"
                required
                value={province}
                onChange={(e) => setProvince(e.target.value)}
                className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>

            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Pricing Plan
              <select
                value={pricingPlan}
                onChange={(e) => setPricingPlan(e.target.value as School['pricingPlan'])}
                className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {PRICING_PLANS.map((plan) => (
                  <option key={plan} value={plan}>
                    {plan}
                  </option>
                ))}
              </select>
            </label>

            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Payment Status
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as School['paymentStatus'])}
                className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {PAYMENT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </label>

            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Compliance Score (0–100)
              <input
                type="number"
                min={0}
                max={100}
                value={complianceScore}
                onChange={(e) => setComplianceScore(e.target.value)}
                className="mt-1 w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>

            <label className="flex items-center gap-2.5 pt-5 font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={gradeSetupDone}
                onChange={(e) => setGradeSetupDone(e.target.checked)}
                className="w-4 h-4 accent-blue-600 rounded"
              />
              Grade scale setup complete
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
              className="min-h-[40px] px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
            >
              {isEditing ? 'Save Changes' : 'Register School'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
