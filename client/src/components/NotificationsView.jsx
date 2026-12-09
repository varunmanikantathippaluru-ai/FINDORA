import React, { useState, useMemo } from 'react';
import {
  Bell,
  Sparkles,
  ShieldCheck,
  CheckCheck,
  Clock,
  Info,
  ArrowRight,
} from 'lucide-react';
import { DemoBadge } from './StatusBadge.jsx';
import { EmptyState } from './ui/EmptyState.jsx';
import { ListSkeleton } from './ui/Skeletons.jsx';

export function NotificationsView({
  notifications,
  loading,
  onMarkRead,
  onMarkAllRead,
  onNavigate,
}) {
  const [filter, setFilter] = useState('all');

  const filtered = useMemo(
    () =>
      notifications.filter((n) => {
        if (filter === 'all') return true;
        return n.type === filter;
      }),
    [notifications, filter]
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const typeMeta = {
    new_match: {
      icon: Sparkles,
      style: 'bg-[#54D6C7]/15 text-[#54D6C7] border-[#54D6C7]/35',
      targetTab: 'detective',
      cta: 'Inspect Match',
    },
    verification_request: {
      icon: ShieldCheck,
      style: 'bg-[#7298FF]/15 text-[#9CB7FF] border-[#7298FF]/35',
      targetTab: 'recovery',
      cta: 'Open Verification',
    },
    claim_update: {
      icon: CheckCheck,
      style: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
      targetTab: 'recovery',
      cta: 'View Claim Status',
    },
    case_activity: {
      icon: Info,
      style: 'bg-slate-700/50 text-slate-300 border-slate-600/60',
      targetTab: 'registry',
      cta: 'View Case',
    },
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5 animate-fade-in">
      <div className="surface-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter notifications">
          {[
            { id: 'all', label: 'All Alerts' },
            { id: 'new_match', label: 'Potential Matches' },
            { id: 'verification_request', label: 'Verification Requests' },
            { id: 'claim_update', label: 'Claim Updates' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7] ${
                filter === tab.id
                  ? 'bg-[#54D6C7] text-[#0A0F1C]'
                  : 'bg-[#192438] text-slate-300 border border-slate-700/70 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={unreadCount === 0}
          onClick={onMarkAllRead}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-700 bg-[#192438] text-xs font-semibold text-slate-200 hover:bg-[#213049] disabled:opacity-45 transition-colors btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7]"
        >
          <CheckCheck className="w-3.5 h-3.5 text-[#54D6C7]" aria-hidden="true" />
          Mark all read
        </button>
      </div>

      {loading ? (
        <ListSkeleton count={3} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No Investigation Alerts"
          description="Alerts for new FINDORA AI Detective matches, verification requests, and claim updates appear here."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((n) => {
            const meta = typeMeta[n.type] || typeMeta.case_activity;
            const Icon = meta.icon;

            return (
              <div
                key={n.id}
                className={`rounded-2xl border p-4 transition-all duration-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  n.read
                    ? 'bg-[#121A2B] border-slate-800/80 opacity-85'
                    : 'bg-[#192438]/90 border-[#54D6C7]/35 shadow-card'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div className={`p-2.5 rounded-xl border shrink-0 ${meta.style}`}>
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {!n.read && (
                        <span
                          className="w-2 h-2 rounded-full bg-[#54D6C7]"
                          title="Unread"
                          aria-label="Unread alert"
                        />
                      )}
                      <h2 className="text-sm font-semibold text-[#F5F7FB]">{n.title}</h2>
                      {n.isDemo && <DemoBadge />}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{n.message}</p>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 pt-0.5 font-mono">
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      <span>
                        {n.createdAt ? new Date(n.createdAt).toLocaleString() : 'Just now'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => onMarkRead(n.id)}
                      className="px-3 py-1.5 rounded-xl border border-slate-700 bg-[#121A2B] text-xs font-medium text-slate-300 hover:text-white hover:bg-[#192438] transition-colors"
                    >
                      Mark read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.read) onMarkRead(n.id);
                      onNavigate(meta.targetTab);
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-[#54D6C7] hover:bg-[#3fc4b4] text-[#0A0F1C] text-xs font-bold inline-flex items-center gap-1 btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    {meta.cta} <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
