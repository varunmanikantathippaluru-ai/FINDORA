import React from 'react';
import {
  SearchX,
  PackageCheck,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  Clock,
  Activity,
  FlaskConical,
  AlertTriangle,
  MapPin,
  FolderSearch,
  Bell,
  ShieldCheck,
} from 'lucide-react';
import { DemoBadge, StatusBadge } from './StatusBadge.jsx';
import { CountUpNumber } from './ui/CountUpNumber.jsx';
import { SHOWCASE_ITEMS } from '../utils/showcaseAssets.js';

function formatRelativeTime(isoString) {
  if (!isoString) return 'Just now';
  const diffMs = Date.now() - Date.parse(isoString);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function DashboardView({
  stats,
  items = [],
  notifications = [],
  loading,
  health,
  onNavigate,
  onSeedDemo,
  seedingDemo,
}) {
  const counts = stats?.counts || {
    totalLost: 0,
    totalFound: 0,
    potentialMatches: 0,
    recoveredItems: 0,
    pipeline: {
      pendingMatches: 0,
      verificationPending: 0,
      awaitingHumanReview: 0,
      approvedClaims: 0,
      recoveredCases: 0,
    },
  };

  const recentActivity = stats?.recentActivity || [];
  const recentReports = items.slice(0, 4);
  const notifPreview = notifications.slice(0, 3);
  const unreadNotifs = notifications.filter((n) => !n.read).length;

  const databaseReady = health?.services?.database?.configured;
  const aiReady = health?.services?.ai?.configured;
  const isProd = health?.environment === 'production';
  const isEmpty = counts.totalLost === 0 && counts.totalFound === 0;

  const totalReports = counts.totalLost + counts.totalFound;
  const lostShare = totalReports > 0 ? Math.round((counts.totalLost / totalReports) * 100) : 50;
  const foundShare = totalReports > 0 ? 100 - lostShare : 50;

  const totalPipelineCases =
    (counts.pipeline?.pendingMatches || 0) +
    (counts.pipeline?.verificationPending || 0) +
    (counts.pipeline?.approvedClaims || 0) +
    (counts.pipeline?.recoveredCases || 0);
  const recoveryProgressPct =
    totalPipelineCases > 0
      ? Math.round(((counts.pipeline?.recoveredCases || 0) / totalPipelineCases) * 100)
      : 0;

  const kpiCards = [
    {
      label: 'Lost Reports',
      value: counts.totalLost,
      sub: 'Logged loss filings',
      icon: SearchX,
      iconStyle: 'bg-rose-500/15 text-rose-300 border-rose-500/25',
    },
    {
      label: 'Found Reports',
      value: counts.totalFound,
      sub: 'Logged found items',
      icon: PackageCheck,
      iconStyle: 'bg-[#54D6C7]/15 text-[#54D6C7] border-[#54D6C7]/25',
    },
    {
      label: 'Potential Matches',
      value: counts.potentialMatches,
      sub: `${counts.pipeline?.awaitingHumanReview || 0} awaiting review`,
      icon: Sparkles,
      iconStyle: 'bg-[#7298FF]/15 text-[#9CB7FF] border-[#7298FF]/25',
    },
    {
      label: 'Recovered Items',
      value: counts.recoveredItems,
      sub: `${counts.pipeline?.approvedClaims || 0} approved for handover`,
      icon: CheckCircle2,
      iconStyle: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25',
    },
  ];

  const pipelineStages = [
    {
      label: 'Pending Match',
      value: counts.pipeline?.pendingMatches || 0,
      barColor: 'bg-amber-400',
      tab: 'detective',
    },
    {
      label: 'Verification',
      value: counts.pipeline?.verificationPending || 0,
      barColor: 'bg-[#54D6C7]',
      tab: 'recovery',
    },
    {
      label: 'Human Review',
      value: counts.pipeline?.awaitingHumanReview || 0,
      barColor: 'bg-[#7298FF]',
      tab: 'recovery',
    },
    {
      label: 'Approved',
      value: counts.pipeline?.approvedClaims || 0,
      barColor: 'bg-blue-400',
      tab: 'recovery',
    },
    {
      label: 'Recovered',
      value: counts.pipeline?.recoveredCases || 0,
      barColor: 'bg-emerald-400',
      tab: 'recovery',
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Welcome Hero */}
      <section className="surface-card p-6 sm:p-7 relative overflow-hidden">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-center">
          <div className="xl:col-span-7 space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#192438] border border-[#54D6C7]/30 text-[11px] font-semibold uppercase tracking-widest text-[#54D6C7]">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              FINDORA · Intelligent Lost &amp; Found
            </div>
            <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-[#F5F7FB]">
              Lost something? Let&apos;s find it.
            </h2>
            <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
              Analyze uploaded photographs ephemerally, cross-examine lost and found reports across
              visual, semantic, location, and timeline signals, and confirm true ownership through
              sealed human-reviewed verification.
            </p>
            <div className="pt-2 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onNavigate('report-lost')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#54D6C7] hover:bg-[#3fc4b4] text-[#0A0F1C] text-xs sm:text-sm font-bold shadow-glow btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <SearchX className="w-4 h-4" aria-hidden="true" />
                Report Lost Item
              </button>
              <button
                type="button"
                onClick={() => onNavigate('report-found')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#7298FF] hover:bg-[#5d87fa] text-[#0A0F1C] text-xs sm:text-sm font-bold btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <PackageCheck className="w-4 h-4" aria-hidden="true" />
                Report Found Item
              </button>
              {isEmpty && databaseReady && !isProd && (
                <button
                  type="button"
                  onClick={onSeedDemo}
                  disabled={seedingDemo}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-300 text-xs font-semibold hover:bg-amber-500/20 transition-colors disabled:opacity-60"
                >
                  <FlaskConical className="w-4 h-4" aria-hidden="true" />
                  {seedingDemo ? 'Loading Demo Cases...' : 'Load Demo Cases (Demo Only)'}
                </button>
              )}
            </div>
          </div>

          {/* Illustrative Category Photography Strip */}
          <div className="xl:col-span-5 space-y-2">
            <div className="grid grid-cols-3 gap-2.5">
              {SHOWCASE_ITEMS.slice(0, 3).map((asset) => (
                <div
                  key={asset.id}
                  className="group relative h-24 sm:h-28 rounded-xl overflow-hidden border border-slate-700/70 bg-[#0A0F1C]"
                >
                  <img
                    src={asset.src}
                    alt={asset.alt}
                    loading="lazy"
                    className="w-full h-full object-cover opacity-85 group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0A0F1C]/90 via-[#0A0F1C]/20 to-transparent" />
                  <div className="absolute bottom-1.5 left-2 right-2">
                    <div className="text-[11px] font-semibold text-[#F5F7FB] truncate">
                      {asset.title}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-slate-400 text-right">
              Illustrative category showcase · Uploaded report photos are analyzed ephemerally
            </p>
          </div>
        </div>
      </section>

      {/* Integration Setup Alert (Provider-Agnostic) */}
      {health && (!databaseReady || !aiReady) && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 flex items-start gap-3"
        >
          <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs text-amber-200">
            <p className="font-semibold text-amber-100">Backend Configuration Incomplete</p>
            <p className="mt-0.5">
              {!databaseReady && 'Database service is unavailable. '}
              {!aiReady && 'Visual Intelligence AI service is not configured on the server. '}
              Configure server environment variables to enable live matching.
            </p>
          </div>
        </div>
      )}

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((card, idx) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className={`surface-card p-5 animate-slide-up stagger-${idx + 1} hover:border-slate-700 transition-colors`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {card.label}
                </span>
                <div className={`p-2 rounded-xl border ${card.iconStyle}`}>
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </div>
              </div>
              <div className="mt-3">
                {loading ? (
                  <div className="h-9 w-16 bg-slate-800 rounded-lg animate-pulse" />
                ) : (
                  <CountUpNumber
                    value={card.value}
                    className="text-3xl font-display font-bold tracking-tight text-[#F5F7FB]"
                  />
                )}
              </div>
              <p className="mt-1.5 text-xs text-slate-400 truncate">{card.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Lost vs Found Overview + Recovery Pipeline + Notifications Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 8 cols: Data Visualizations & Recovery Pipeline */}
        <div className="lg:col-span-8 space-y-6">
          <div className="surface-card p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-display font-semibold text-[#F5F7FB]">
                  Lost vs. Found &amp; Matching Overview
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Live database distribution and human-verified recovery progress
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('recovery')}
                className="text-xs font-semibold text-[#54D6C7] hover:text-[#7AE4D8] inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7] rounded"
              >
                Open Recovery Queue <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Dual Distribution Bars */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="surface-subcard p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-200">Intake Balance</span>
                  <span className="font-mono text-slate-400">{totalReports} total reports</span>
                </div>
                <div className="h-2.5 rounded-full bg-[#0A0F1C] overflow-hidden flex">
                  {totalReports > 0 ? (
                    <>
                      <div
                        className="h-full bg-rose-400 transition-all duration-500"
                        style={{ width: `${lostShare}%` }}
                        title={`Lost: ${counts.totalLost}`}
                      />
                      <div
                        className="h-full bg-[#54D6C7] transition-all duration-500"
                        style={{ width: `${foundShare}%` }}
                        title={`Found: ${counts.totalFound}`}
                      />
                    </>
                  ) : (
                    <div className="h-full w-full bg-slate-800" />
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-rose-400" />
                    Lost ({counts.totalLost})
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#54D6C7]" />
                    Found ({counts.totalFound})
                  </span>
                </div>
              </div>

              <div className="surface-subcard p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-200">Recovery Completion</span>
                  <span className="font-mono text-[#54D6C7] font-semibold">
                    {recoveryProgressPct}%
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-[#0A0F1C] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#7298FF] to-[#54D6C7] transition-all duration-500"
                    style={{ width: `${recoveryProgressPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>{counts.pipeline?.recoveredCases || 0} recovered</span>
                  <span>{totalPipelineCases} matched cases</span>
                </div>
              </div>
            </div>

            {/* 5-Stage Pipeline Tiles */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {pipelineStages.map((stage) => (
                <button
                  key={stage.label}
                  type="button"
                  onClick={() => onNavigate(stage.tab)}
                  className="text-left p-3.5 rounded-xl bg-[#192438]/60 border border-slate-700/60 hover:border-[#54D6C7]/45 hover:bg-[#192438] transition-all group btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7]"
                >
                  <div className={`w-7 h-1 rounded-full ${stage.color} mb-2.5`} />
                  <div className="text-2xl font-display font-bold text-[#F5F7FB] group-hover:text-[#54D6C7] transition-colors">
                    {loading ? '—' : stage.value}
                  </div>
                  <div className="text-[11px] font-medium text-slate-400 mt-1">{stage.label}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Recent Reports */}
          <section className="surface-card p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-display font-semibold text-[#F5F7FB]">
                  Recent Reports
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Latest filings (private ownership clues remain sealed server-side)
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('registry')}
                className="text-xs font-semibold text-[#7298FF] hover:text-[#9CB7FF] inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7] rounded"
              >
                View Registry <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[1, 2].map((i) => (
                  <div key={i} className="h-24 rounded-xl bg-slate-800/70 animate-pulse" />
                ))}
              </div>
            ) : recentReports.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-400">
                No reports filed yet. Click <strong>Report Lost Item</strong> or{' '}
                <strong>Report Found Item</strong> above to create your first case.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {recentReports.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate('registry')}
                    className="text-left p-3.5 rounded-xl bg-[#192438]/60 border border-slate-700/60 hover:border-[#54D6C7]/45 hover:bg-[#192438] transition-all space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge status={item.type} />
                      <StatusBadge status={item.status} />
                    </div>
                    <div className="text-sm font-semibold text-[#F5F7FB] truncate">
                      {item.title}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400 gap-2">
                      <span className="inline-flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{item.location}</span>
                      </span>
                      <span className="font-mono shrink-0">{item.eventDate}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right 4 cols: Recent Recovery Activity + Notifications Preview */}
        <div className="lg:col-span-4 space-y-6">
          <div className="surface-card p-5 flex flex-col">
            <div className="flex items-center justify-between mb-3.5">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#54D6C7]" aria-hidden="true" />
                <h2 className="text-sm font-display font-semibold text-[#F5F7FB]">
                  Recent Activity
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="text-xs font-medium text-slate-400 hover:text-[#54D6C7]"
              >
                All alerts
              </button>
            </div>

            {loading ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-14 rounded-xl bg-slate-800/70 animate-pulse" />
                ))}
              </div>
            ) : recentActivity.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Activity appears here as reports, matches, and verifications progress.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1 custom-scrollbar">
                {recentActivity.slice(0, 5).map((event) => (
                  <button
                    key={event.id}
                    type="button"
                    onClick={() =>
                      onNavigate(
                        event.type === 'new_match'
                          ? 'detective'
                          : event.type === 'verification_request' || event.type === 'claim_update'
                            ? 'recovery'
                            : 'registry'
                      )
                    }
                    className="w-full text-left p-3 rounded-xl bg-[#192438]/60 border border-slate-700/60 hover:border-[#7298FF]/45 hover:bg-[#192438] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-[#F5F7FB] leading-snug">
                        {event.title}
                      </span>
                      {event.isDemo && <DemoBadge />}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{event.message}</p>
                    <div className="mt-1.5 flex items-center gap-1 text-[10px] text-slate-500">
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      <span>{formatRelativeTime(event.createdAt)}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Notifications Preview */}
          <div className="surface-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#7298FF]" aria-hidden="true" />
                <h2 className="text-sm font-display font-semibold text-[#F5F7FB]">
                  Notifications Preview
                </h2>
              </div>
              {unreadNotifs > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#54D6C7]/20 text-[#54D6C7] border border-[#54D6C7]/35">
                  {unreadNotifs} unread
                </span>
              )}
            </div>

            {notifPreview.length === 0 ? (
              <p className="text-xs text-slate-400 py-3">No notifications yet.</p>
            ) : (
              <div className="space-y-2">
                {notifPreview.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => onNavigate('notifications')}
                    className="w-full text-left p-2.5 rounded-xl bg-[#192438]/50 border border-slate-800 hover:border-slate-700 transition-colors flex items-start gap-2.5"
                  >
                    <span
                      className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                        n.read ? 'bg-slate-600' : 'bg-[#54D6C7]'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-200 truncate">{n.title}</div>
                      <div className="text-[11px] text-slate-400 truncate">{n.message}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* How FINDORA Works */}
      <section aria-labelledby="how-findora-works" className="surface-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 id="how-findora-works" className="text-base font-display font-semibold text-[#F5F7FB]">
              How FINDORA Works
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Four-stage intelligent recovery with zero binary image retention and mandatory human
              sign-off
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onNavigate('detective')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-[#192438]"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#54D6C7]" aria-hidden="true" />
              AI Detective
            </button>
            <button
              type="button"
              onClick={() => onNavigate('registry')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-[#192438]"
            >
              <FolderSearch className="w-3.5 h-3.5 text-[#7298FF]" aria-hidden="true" />
              Items Registry
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {[
            {
              step: '01 · Ephemeral Visual Intake',
              icon: PackageCheck,
              desc: 'Temporary photos are analyzed in memory to extract colors, markings, and wear—then discarded immediately without storing binaries.',
            },
            {
              step: '02 · Four-Signal Matching',
              icon: Sparkles,
              desc: 'Intelligent Match Engine evaluates visual, semantic, location, and temporal signals, highlighting both evidence and discrepancies.',
            },
            {
              step: '03 · Sealed Ownership Challenge',
              icon: ShieldCheck,
              desc: 'Private identifying details stay locked server-side. FINDORA generates targeted questions without revealing protected answers.',
            },
            {
              step: '04 · Human Investigator Sign-Off',
              icon: CheckCircle2,
              desc: 'AI alignment is strictly advisory. A human reviewer verifies claimant responses against sealed notes before approving recovery.',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.step} className="surface-subcard p-4 space-y-2">
                <div className="flex items-center gap-2 font-mono font-semibold text-[#54D6C7]">
                  <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{card.step}</span>
                </div>
                <p className="text-slate-300 leading-relaxed">{card.desc}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
