import React, { useEffect } from 'react';
import { X, Lock } from 'lucide-react';

export function PasscodeModal({
  open,
  title = 'Investigator Passcode Required',
  inputLabel = 'Enter INVESTIGATOR_PASSCODE',
  submitLabel = 'Verify & Continue',
  submitVariant = 'primary',
  passcode = '',
  error = '',
  loading = false,
  onPasscodeChange,
  onSubmit,
  onClose,
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !loading) onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, loading, onClose]);

  if (!open) return null;

  const submitClasses =
    submitVariant === 'danger'
      ? 'bg-rose-500 hover:bg-rose-600 text-white'
      : 'bg-[#54D6C7] hover:bg-[#43C5B6] text-[#081018]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="passcode-dialog-title"
      className="fixed inset-0 z-50 bg-[#050811]/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <form
        onSubmit={onSubmit}
        className="bg-[#121A2B] rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-white/[0.1] space-y-4 animate-slide-up"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-4 h-4 text-[#54D6C7] shrink-0" aria-hidden="true" />
            <h3 id="passcode-dialog-title" className="text-base font-bold text-[#F5F7FB] truncate">
              {title}
            </h3>
          </div>
          <button
            type="button"
            disabled={loading}
            aria-label="Close passcode prompt"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <p
            id="passcode-dialog-error"
            role="alert"
            className="text-xs text-rose-300 bg-rose-500/15 border border-rose-400/30 rounded-lg px-3 py-2"
          >
            {error}
          </p>
        )}

        <div>
          <label
            htmlFor="passcode-dialog-input"
            className="block text-xs font-semibold text-slate-300 mb-1.5"
          >
            {inputLabel}
          </label>
          <input
            id="passcode-dialog-input"
            type="password"
            required
            autoFocus
            aria-describedby={error ? 'passcode-dialog-error' : undefined}
            value={passcode}
            onChange={(e) => onPasscodeChange?.(e.target.value)}
            placeholder="Enter passcode"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#0E1525] border border-white/[0.12] text-sm text-[#F5F7FB] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#54D6C7]/40"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className={`btn-press w-full py-2.5 rounded-xl text-xs font-bold disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7] ${submitClasses}`}
        >
          {loading ? 'Verifying...' : submitLabel}
        </button>
      </form>
    </div>
  );
}
