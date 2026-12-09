import React from 'react';

const STYLES = {
  open: 'bg-[#7298FF]/15 text-[#9CB7FF] border-[#7298FF]/30',
  pending: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  verification_pending: 'bg-[#54D6C7]/15 text-[#7AE4D8] border-[#54D6C7]/35',
  awaiting_claimant_answers: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  awaiting_human_review: 'bg-indigo-500/15 text-indigo-300 border-indigo-400/35',
  approved: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  claim_approved: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  recovered: 'bg-[#54D6C7]/20 text-[#54D6C7] border-[#54D6C7]/45',
  rejected: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  dismissed: 'bg-slate-700/40 text-slate-400 border-slate-600/50',
  lost: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
  found: 'bg-[#54D6C7]/15 text-[#7AE4D8] border-[#54D6C7]/35',
};

const LABELS = {
  open: 'Open Case',
  pending: 'Pending Match',
  verification_pending: 'Verification Pending',
  awaiting_claimant_answers: 'Awaiting Claimant',
  awaiting_human_review: 'Review Required',
  approved: 'Approved Claim',
  claim_approved: 'Claim Approved',
  recovered: 'Recovered',
  rejected: 'Rejected',
  dismissed: 'Dismissed',
  lost: 'Lost Item',
  found: 'Found Item',
};

export function StatusBadge({ status, className = '' }) {
  const style = STYLES[status] || 'bg-slate-700/40 text-slate-300 border-slate-600/50';
  const label = LABELS[status] || status;

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide border ${style} ${className}`}
    >
      {label}
    </span>
  );
}

export function DemoBadge() {
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/40">
      Demo Data
    </span>
  );
}
