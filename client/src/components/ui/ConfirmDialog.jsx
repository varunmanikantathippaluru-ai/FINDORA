import React, { useEffect } from 'react';
import { AlertTriangle, ShieldCheck, X, Loader2 } from 'lucide-react';

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !loading) onCancel?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, loading, onCancel]);

  if (!open) return null;

  const isDanger = variant === 'danger';
  const confirmClasses = isDanger
    ? 'bg-rose-600 hover:bg-rose-500 text-white'
    : variant === 'success'
      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
      : 'bg-[#54D6C7] hover:bg-[#3fc4b4] text-[#0A0F1C]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-[60] bg-[#040711]/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
    >
      <div className="w-full max-w-md bg-[#121A2B] border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden animate-scale-in">
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div
              className={`p-2 rounded-xl border ${
                isDanger
                  ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                  : 'bg-[#54D6C7]/15 border-[#54D6C7]/30 text-[#54D6C7]'
              }`}
            >
              {isDanger ? (
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              )}
            </div>
            <h3 id="confirm-dialog-title" className="text-base font-bold text-[#F5F7FB]">
              {title}
            </h3>
          </div>
          <button
            type="button"
            disabled={loading}
            aria-label="Close confirmation dialog"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-4 space-y-5">
          <p className="text-sm text-slate-300 leading-relaxed">{description}</p>
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={onCancel}
              className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7]"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={onConfirm}
              className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 btn-press disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7] ${confirmClasses}`}
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{confirmLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
