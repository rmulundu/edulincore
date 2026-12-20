import { getPasswordStrength } from '../utils/passwordUtils';

interface PasswordStrengthMeterProps {
  password: string;
}

export function PasswordStrengthMeter({ password }: PasswordStrengthMeterProps) {
  if (!password) return null;

  const strength = getPasswordStrength(password);
  const { checks } = strength;

  return (
    <div className="mt-2 space-y-1.5" aria-live="polite">
      <div className="flex items-center justify-between text-[11px] font-semibold">
        <span className="text-slate-500 dark:text-slate-400">Strength</span>
        <span className={strength.textColor}>{strength.label}</span>
      </div>
      <div className="grid grid-cols-4 gap-1">
        {[1, 2, 3, 4].map((segment) => (
          <div
            key={segment}
            className={`h-1.5 rounded-full transition-colors ${
              strength.score >= segment ? strength.barColor : 'bg-slate-200 dark:bg-slate-700'
            }`}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] font-medium">
        <span className={checks.minLength ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}>
          8+ chars
        </span>
        <span
          className={
            checks.hasUpper && checks.hasLower
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-slate-400'
          }
        >
          A-z
        </span>
        <span className={checks.hasNumber ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}>
          0-9
        </span>
        <span className={checks.hasSymbol ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}>
          Symbol
        </span>
      </div>
    </div>
  );
}
