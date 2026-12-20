import {
  Building2,
  MapPin,
  Pencil,
  Server,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { School, UserAccount, UserRole } from '../types';
import { useAppDatabase } from '../hooks/useAppDatabase';
import { ROLE_DEFINITIONS } from '../services/rbacService';
import { formatDateTime } from '../utils/formatters';

interface SchoolDetailsModalProps {
  school: School;
  onClose: () => void;
  onEditSchool: (school: School) => void;
  onProvisionSchoolUser: (school: School, role: UserRole) => void;
  onEditUser: (user: UserAccount) => void;
}

export function SchoolDetailsModal({
  school,
  onClose,
  onEditSchool,
  onProvisionSchoolUser,
  onEditUser,
}: SchoolDetailsModalProps) {
  const { db } = useAppDatabase();

  const schoolUsers = db.users.filter((u) => u.schoolId === school.id);
  const headteachers = schoolUsers.filter((u) => u.role === 'headteacher');
  const schoolIts = schoolUsers.filter((u) => u.role === 'school_it');
  const teachers = schoolUsers.filter((u) => u.role === 'teacher');
  const enrolledStudents = db.students.filter((s) => s.schoolId === school.id);
  const classes = db.classMappings.filter((c) => c.schoolId === school.id);
  const marksCount = db.marks.filter((m) => m.schoolId === school.id).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="school-details-title"
    >
      <div className="w-full max-w-2xl my-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-blue-900 text-white flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-200 shrink-0" />
              <h2 id="school-details-title" className="text-base font-bold truncate">
                {school.name}
              </h2>
            </div>
            <p className="text-xs text-blue-200 flex flex-wrap items-center gap-2">
              <span className="font-mono-num">EMIS: {school.code}</span>
              <span>·</span>
              <span>{school.level}</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3 h-3" />
                {school.district}, {school.province}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white shrink-0"
            aria-label="Close school details"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Quick Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onEditSchool(school)}
              className="min-h-[36px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit School
            </button>
            <button
              type="button"
              onClick={() => onProvisionSchoolUser(school, 'headteacher')}
              className="min-h-[36px] px-3.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <UserCheck className="w-3.5 h-3.5" />
              Add Headteacher
            </button>
            <button
              type="button"
              onClick={() => onProvisionSchoolUser(school, 'school_it')}
              className="min-h-[36px] px-3.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-800 dark:text-blue-200 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Add School IT
            </button>
          </div>

          {/* Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
              <p className="text-slate-500">Enrolled Learners</p>
              <p className="text-xl font-extrabold font-mono-num mt-0.5">
                {enrolledStudents.length || school.studentCount}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
              <p className="text-slate-500">Teachers</p>
              <p className="text-xl font-extrabold font-mono-num mt-0.5">
                {teachers.length || school.teacherCount}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
              <p className="text-slate-500">Classes / Marks</p>
              <p className="text-xl font-extrabold font-mono-num mt-0.5">
                {classes.length} / {marksCount}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
              <p className="text-slate-500">Compliance</p>
              <p className="text-xl font-extrabold font-mono-num mt-0.5">
                {school.complianceScore}%
              </p>
            </div>
          </div>

          {/* Institution Metadata */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-t border-b border-slate-100 dark:border-slate-800 py-3.5">
            <div>
              <p className="text-slate-500">Pricing Plan</p>
              <p className="font-semibold mt-0.5">{school.pricingPlan}</p>
            </div>
            <div>
              <p className="text-slate-500">Payment</p>
              <p
                className={`font-semibold mt-0.5 ${
                  school.paymentStatus === 'Paid'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : school.paymentStatus === 'Partially Paid'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-red-700 dark:text-red-400'
                }`}
              >
                {school.paymentStatus}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Grade Setup</p>
              <p className="font-semibold mt-0.5">
                {school.gradeSetupDone ? 'Complete' : 'Pending'}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Last Updated</p>
              <p className="font-mono-num text-[11px] font-medium mt-0.5">
                {formatDateTime(school.lastSyncAt)}
              </p>
            </div>
          </div>

          {/* School Leadership & Accounts */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              Assigned School Leadership & Accounts ({schoolUsers.length})
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                <p className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                  Headteacher ({headteachers.length})
                </p>
                {headteachers.length === 0 ? (
                  <p className="text-slate-500 text-[11px]">No Headteacher assigned yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {headteachers.map((u) => (
                      <div key={u.id} className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{u.fullName}</p>
                          <p className="text-[11px] text-slate-500 truncate">{u.email}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onEditUser(u)}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                        >
                          Edit
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                <p className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5 text-blue-600" />
                  School IT Officer ({schoolIts.length})
                </p>
                {schoolIts.length === 0 ? (
                  <p className="text-slate-500 text-[11px]">No School IT Officer assigned yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {schoolIts.map((u) => (
                      <div key={u.id} className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{u.fullName}</p>
                          <p className="text-[11px] text-slate-500 truncate">{u.email}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onEditUser(u)}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                        >
                          Edit
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {schoolUsers.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {schoolUsers.map((u) => (
                  <div key={u.id} className="px-3 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {u.fullName}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {u.email} · {ROLE_DEFINITIONS[u.role].shortLabel}
                        {u.phoneNumber ? ` · ${u.phoneNumber}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          u.active
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                            : 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-400'
                        }`}
                      >
                        {u.active ? 'Active' : 'Suspended'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onEditUser(u)}
                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Edit
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
