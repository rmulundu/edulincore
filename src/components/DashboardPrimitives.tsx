import React from 'react';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface DashboardHeaderProps {
  scopeLabel: string;
  title: string;
  subtitle: string;
  metaText?: string;
  actions?: React.ReactNode;
}

/**
 * Clean single-level executive header band tailored to each portal's access tier.
 * Avoids pills and heavy drop shadows per dashboard design discipline.
 */
export function DashboardHeader({
  scopeLabel,
  title,
  subtitle,
  metaText,
  actions,
}: DashboardHeaderProps) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
      <div className="space-y-1 min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
          {scopeLabel}
          {metaText ? (
            <span className="text-slate-400 dark:text-slate-500 font-semibold font-mono-num">
              {' · '}
              {metaText}
            </span>
          ) : null}
        </p>
        <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
          {title}
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-2xl">
          {subtitle}
        </p>
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>
      ) : null}
    </div>
  );
}

export type StatTone = 'default' | 'primary' | 'success' | 'warning' | 'danger';

const VALUE_TONE_CLASSES: Record<StatTone, string> = {
  default: 'text-slate-900 dark:text-white',
  primary: 'text-blue-700 dark:text-blue-400',
  success: 'text-emerald-700 dark:text-emerald-400',
  warning: 'text-amber-700 dark:text-amber-400',
  danger: 'text-red-700 dark:text-red-400',
};

const ICON_TONE_CLASSES: Record<StatTone, string> = {
  default: 'text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800',
  primary: 'text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60',
  success: 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60',
  warning: 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60',
  danger: 'text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/60',
};

export interface StatTileProps {
  label: string;
  value: string | number;
  caption?: string;
  icon?: LucideIcon;
  tone?: StatTone;
  actionLabel?: string;
  onClick?: () => void;
}

export function StatTile({
  label,
  value,
  caption,
  icon: Icon,
  tone = 'default',
  actionLabel,
  onClick,
}: StatTileProps) {
  const inner = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</p>
        {Icon ? (
          <span
            className={`w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 ${ICON_TONE_CLASSES[tone]}`}
          >
            <Icon className="w-4 h-4" />
          </span>
        ) : null}
      </div>
      <p className={`text-2xl sm:text-[26px] font-extrabold font-mono-num tracking-tight mt-2 ${VALUE_TONE_CLASSES[tone]}`}>
        {value}
      </p>
      {actionLabel ? (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 dark:text-blue-400 mt-1.5">
          {actionLabel}
          <ArrowRight className="w-3 h-3" />
        </span>
      ) : caption ? (
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 font-mono-num truncate">
          {caption}
        </p>
      ) : null}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 hover:border-blue-400 dark:hover:border-blue-600 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        {inner}
      </button>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
      {inner}
    </div>
  );
}

export interface SectionCardProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function SectionCard({
  title,
  subtitle,
  action,
  children,
  className = '',
}: SectionCardProps) {
  return (
    <section
      className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            {title}
          </h3>
          {subtitle ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
          ) : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}

export interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryAction?: React.ReactNode;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryAction,
}: EmptyStateProps) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60 px-6 py-10 text-center space-y-3">
      <div className="w-11 h-11 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto">
        <Icon className="w-5 h-5" />
      </div>
      <div className="space-y-1 max-w-md mx-auto">
        <p className="text-sm font-bold text-slate-900 dark:text-white">{title}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{description}</p>
      </div>
      {(actionLabel && onAction) || secondaryAction ? (
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          {actionLabel && onAction ? (
            <button
              type="button"
              onClick={onAction}
              className="min-h-[40px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              {actionLabel}
            </button>
          ) : null}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  );
}

export interface SetupStepProps {
  stepNumber: number;
  title: string;
  description: string;
  done: boolean;
  actionLabel: string;
  onAction: () => void;
}

export function SetupChecklistItem({
  stepNumber,
  title,
  description,
  done,
  actionLabel,
  onAction,
}: SetupStepProps) {
  return (
    <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0">
        {done ? (
          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        ) : (
          <span className="w-5 h-5 rounded-full border border-slate-300 dark:border-slate-600 text-[11px] font-mono-num font-bold text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 mt-0.5">
            {stepNumber}
          </span>
        )}
        <div className="min-w-0">
          <p
            className={`text-xs font-bold ${
              done
                ? 'text-slate-500 dark:text-slate-400 line-through'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {title}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{description}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onAction}
        className={`min-h-[34px] px-3 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
          done
            ? 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            : 'bg-blue-700 hover:bg-blue-800 text-white'
        }`}
      >
        {done ? 'View' : actionLabel}
      </button>
    </div>
  );
}

export interface ProgressRowProps {
  label: string;
  countText: string;
  percent: number;
  barClassName?: string;
}

export function ProgressRow({
  label,
  countText,
  percent,
  barClassName = 'bg-blue-600 dark:bg-blue-500',
}: ProgressRowProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-slate-700 dark:text-slate-300 truncate">{label}</span>
        <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 shrink-0">
          {countText}
        </span>
      </div>
      <div className="h-2 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
        <div
          className={`h-full rounded-sm transition-all duration-300 ${barClassName}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
