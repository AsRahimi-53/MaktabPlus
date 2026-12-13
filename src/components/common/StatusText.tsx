import React from 'react';
import { AlertTriangle, Check, Clock, X } from 'lucide-react';

type Tone = 'success' | 'warning' | 'danger' | 'neutral';

export const StatusText: React.FC<{ label: string; tone?: Tone }> = ({
  label,
  tone = 'neutral',
}) => {
  const colorClass =
    tone === 'success'
      ? 'text-emerald-700'
      : tone === 'warning'
        ? 'text-amber-700'
        : tone === 'danger'
          ? 'text-red-700'
          : 'text-slate-600';

  const Icon =
    tone === 'success'
      ? Check
      : tone === 'warning'
        ? Clock
        : tone === 'danger'
          ? AlertTriangle
          : null;

  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap ${colorClass}`}>
      {Icon ? <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> : null}
      <span>{label}</span>
    </span>
  );
};

export const EmptyState: React.FC<{
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, actionLabel, onAction }) => (
  <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
    <p className="text-sm text-slate-600">{title}</p>
    {actionLabel && onAction ? (
      <button
        type="button"
        onClick={onAction}
        className="mt-4 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors cursor-pointer"
      >
        {actionLabel}
      </button>
    ) : null}
  </div>
);

export const ConfirmModal: React.FC<{
  open: boolean;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ open, message, confirmLabel, cancelLabel, onConfirm, onCancel }) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm font-medium text-slate-900 leading-relaxed">{message}</p>
          <button
            type="button"
            onClick={onCancel}
            aria-label={cancelLabel}
            className="rounded p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 cursor-pointer"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
