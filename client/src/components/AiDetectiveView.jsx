import React, { useState } from 'react';
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  XCircle,
  Loader2,
  MapPin,
  Calendar,
  ArrowLeftRight,
  Radar,
  X,
  Package,
  Info,
  Camera,
} from 'lucide-react';
import { StatusBadge, DemoBadge } from './StatusBadge.jsx';
import { EmptyState } from './ui/EmptyState.jsx';
import { ListSkeleton } from './ui/Skeletons.jsx';
import { ConfirmDialog } from './ui/ConfirmDialog.jsx';

function ScoreBar({ label, value }) {
  const safeVal = Math.max(0, Math.min(100, Number(value) || 0));
  const barColor =
    safeVal >= 75
      ? 'bg-emerald-400'
      : safeVal >= 50
        ? 'bg-teal-brand'
        : 'bg-amber-400';

  const textColor =
    safeVal >= 75
      ? 'text-emerald-300'
      : safeVal >= 50
        ? 'text-teal-brand'
        : 'text-amber-300';

  return (
    <div className="rounded-xl bg-[#0E1525] border border-white/[0.06] p-3">
      <div className="flex items-center justify-between text-[11px] mb-2">
        <span className="text-slate-400 font-medium">{label}</span>
        <span className={`font-mono font-bold ${textColor}`}>{safeVal}%</span>
      </div>
      <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
        <div
          className={`h-full rounded-full ${barColor} transition-all duration-500`}
          style={{ width: `${safeVal}%` }}
        />
      </div>
    </div>
  );
}

export function AiDetectiveView({
  items,
  matches,
  sessionItemPhotos = {},
  loading,
  onInvestigateItem,
  investigatingId,
  onInitiateVerification,
  onDismissMatch,
  passcode = '',
  onPasscodeChange,
}) {
  const [selectedSourceId, setSelectedSourceId] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [claimModalMatch, setClaimModalMatch] = useState(null);
  const [claimantName, setClaimantName] = useState('');
  const [claimantContact, setClaimantContact] = useState('');
  const [initiating, setInitiating] = useState(false);
  const [modalError, setModalError] = useState('');

  const [dismissConfirmMatch, setDismissConfirmMatch] = useState(null);
  const [dismissing, setDismissing] = useState(false);
  const [dismissPasscodeMatchId, setDismissPasscodeMatchId] = useState(null);
  const [dismissPasscodeError, setDismissPasscodeError] = useState('');

  const openItems = items.filter((i) => i.status !== 'recovered');
  const filteredMatches = matches.filter((m) =>
    statusFilter === 'all' ? m.status !== 'dismissed' : m.status === statusFilter
  );

  async function handleRunInvestigation() {
    if (!selectedSourceId) return;
    await onInvestigateItem(selectedSourceId);
  }

  async function handleStartVerification(e) {
    e.preventDefault();
    if (!claimModalMatch) return;
    setModalError('');

    try {
      setInitiating(true);
      await onInitiateVerification({
        matchId: claimModalMatch.id,
        claimantName: claimantName.trim(),
        claimantContact: claimantContact.trim(),
      });
      setClaimModalMatch(null);
      setClaimantName('');
      setClaimantContact('');
    } catch (err) {
      setModalError(err.message || 'Failed to generate verification questions.');
    } finally {
      setInitiating(false);
    }
  }

  async function handleConfirmedDismiss() {
    if (!dismissConfirmMatch) return;
    setDismissing(true);
    try {
      const targetId = dismissConfirmMatch.id;
      const result = await onDismissMatch(targetId);
      setDismissConfirmMatch(null);
      if (result === 'PASSCODE_REQUIRED') {
        setDismissPasscodeError('');
        setDismissPasscodeMatchId(targetId);
      }
    } finally {
      setDismissing(false);
    }
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Investigation Launcher */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#121A2B] via-[#131F36] to-[#0E1629] border border-white/[0.08] p-5 sm:p-6 shadow-card">
        <div
          className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-teal-brand/[0.07] blur-3xl pointer-events-none"
          aria-hidden="true"
        />
        <div className="relative flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-teal-brand/10 border border-teal-brand/25 text-[11px] font-semibold uppercase tracking-wider text-teal-brand">
              <Radar className="w-3.5 h-3.5" aria-hidden="true" />
              FINDORA Intelligent Match Engine
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F5F7FB] tracking-tight">
              Cross-Report AI Detective
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              Select any open Lost or Found report to analyze visual signatures, semantic descriptions,
              location proximity, and chronology plausibility. Scores are strictly advisory and never
              approve ownership automatically.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full xl:w-auto xl:min-w-[400px]">
            <select
              aria-label="Select a lost or found case to investigate"
              value={selectedSourceId}
              onChange={(e) => setSelectedSourceId(e.target.value)}
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#0A0F1C] border border-white/[0.12] text-sm text-[#F5F7FB] focus:outline-none focus:ring-2 focus:ring-teal-brand/40 focus:border-teal-brand/50"
            >
              <option value="">Select a case to investigate...</option>
              {openItems.map((item) => (
                <option key={item.id} value={item.id}>
                  [{item.type.toUpperCase()}] {item.title} ({item.eventDate})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleRunInvestigation}
              disabled={!selectedSourceId || Boolean(investigatingId)}
              className="btn-press px-4 py-2.5 rounded-xl bg-teal-brand hover:bg-[#43C5B6] text-[#081018] text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed shrink-0 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-brand"
            >
              {investigatingId ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Investigating...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Investigate Matches
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Filter Bar */}
      <div className="surface-card p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter candidate matches">
          {[
            { id: 'all', label: 'Active Candidates' },
            { id: 'pending', label: 'Pending Match' },
            { id: 'verification_pending', label: 'Verification Pending' },
            { id: 'approved', label: 'Approved' },
            { id: 'recovered', label: 'Recovered' },
            { id: 'dismissed', label: 'Dismissed' },
          ].map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-brand ${
                  active
                    ? 'bg-teal-brand/15 text-teal-brand border border-teal-brand/30'
                    : 'bg-[#192438] text-slate-400 border border-white/[0.06] hover:text-slate-200 hover:border-white/[0.12]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <span className="text-xs font-medium text-slate-400 px-1">
          Showing <span className="text-slate-200 font-semibold">{filteredMatches.length}</span>{' '}
          match dossier{filteredMatches.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Match Cards */}
      {loading ? (
        <ListSkeleton count={2} />
      ) : filteredMatches.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          imageSrc="/images/showcase/headphones.webp"
          imageAlt="Illustrative reference photography of personal audio equipment"
          title="No Candidate Matches in This View"
          description="Select an open Lost or Found report in the detective console above and click Investigate Matches to compare visual traits, semantic details, location proximity, and chronology."
          actions={
            statusFilter !== 'all' ? (
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className="btn-press px-4 py-2 rounded-xl bg-teal-brand/15 border border-teal-brand/30 text-teal-brand text-xs font-semibold hover:bg-teal-brand/25"
              >
                Show Active Candidates
              </button>
            ) : null
          }
        />
      ) : (
        <div className="space-y-5">
          {filteredMatches.map((match) => {
            const lost = match.lostItem;
            const found = match.foundItem;
            const scoreStyle =
              match.overallScore >= 75
                ? 'text-emerald-300 bg-emerald-500/15 border-emerald-400/30'
                : match.overallScore >= 50
                  ? 'text-teal-brand bg-teal-brand/15 border-teal-brand/30'
                  : 'text-amber-300 bg-amber-500/15 border-amber-400/30';

            return (
              <article
                key={match.id}
                className="surface-card overflow-hidden transition-all duration-200 hover:border-white/[0.14]"
              >
                {/* Header */}
                <div className="px-5 sm:px-6 py-4 bg-[#0E1525] border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div
                      className={`px-3.5 py-1.5 rounded-xl border font-mono font-bold text-sm sm:text-base ${scoreStyle}`}
                    >
                      {match.overallScore}% Match
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={match.status} />
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-white/[0.05] text-slate-300 border border-white/[0.08]">
                          <Info className="w-3 h-3 text-periwinkle-brand" aria-hidden="true" />
                          Advisory Signal · Human Approval Required
                        </span>
                        {match.isDemo && <DemoBadge />}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 font-mono">
                        Case Pair #{match.id}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {match.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setModalError('');
                            setClaimModalMatch(match);
                          }}
                          className="btn-press inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-brand hover:bg-[#43C5B6] text-[#081018] text-xs font-bold shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-brand"
                        >
                          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                          Initiate Ownership Verification
                        </button>
                        <button
                          type="button"
                          onClick={() => setDismissConfirmMatch(match)}
                          className="btn-press inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/[0.1] bg-[#192438] text-slate-300 hover:bg-rose-500/15 hover:text-rose-300 hover:border-rose-400/30 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                        >
                          <XCircle className="w-4 h-4" aria-hidden="true" />
                          Dismiss
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Comparison Grid */}
                <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Lost vs Found Side-by-Side */}
                  <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {[
                      {
                        label: 'LOST REPORT',
                        item: lost,
                        badgeClass: 'text-rose-300 bg-rose-500/15 border-rose-400/25',
                        borderClass: 'border-rose-400/20 bg-[#161E31]',
                      },
                      {
                        label: 'FOUND REPORT',
                        item: found,
                        badgeClass: 'text-teal-brand bg-teal-brand/15 border-teal-brand/25',
                        borderClass: 'border-teal-brand/20 bg-[#152033]',
                      },
                    ].map(({ label, item, badgeClass, borderClass }) => {
                      const sessionPhoto = item?.id ? sessionItemPhotos[item.id] : null;
                      return (
                        <div
                          key={label}
                          className={`rounded-xl border p-4 flex flex-col justify-between space-y-3 ${borderClass}`}
                        >
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-widest ${badgeClass}`}
                              >
                                {label}
                              </span>
                              {item?.category && (
                                <span className="text-[11px] font-medium text-slate-400 capitalize">
                                  {item.category}
                                </span>
                              )}
                            </div>

                            {sessionPhoto ? (
                              <div className="relative rounded-lg overflow-hidden border border-white/[0.08] bg-[#0A0F1C] aspect-[16/10]">
                                <img
                                  src={sessionPhoto}
                                  alt={`Uploaded ${label.toLowerCase()} preview for ${item?.title || 'item'}`}
                                  className="w-full h-full object-cover"
                                />
                                <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-[#0A0F1C]/85 text-[10px] font-medium text-slate-200 border border-white/[0.1]">
                                  Session upload preview
                                </span>
                              </div>
                            ) : (
                              <div className="rounded-lg border border-dashed border-white/[0.08] bg-[#0E1525] px-3 py-3 flex items-center gap-2.5 text-[11px] text-slate-400">
                                {item?.photoAnalyzed ? (
                                  <>
                                    <Camera className="w-4 h-4 text-teal-brand shrink-0" aria-hidden="true" />
                                    <span>Photo traits extracted &amp; image discarded</span>
                                  </>
                                ) : (
                                  <>
                                    <Package className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                                    <span>Text-based report dossier</span>
                                  </>
                                )}
                              </div>
                            )}

                            <div>
                              <h4 className="text-sm font-bold text-[#F5F7FB]">
                                {item?.title || 'Unavailable Report'}
                              </h4>
                              <p className="text-xs text-slate-400 mt-1 line-clamp-3 leading-relaxed">
                                {item?.description}
                              </p>
                            </div>

                            {item?.aiVisualAnalysis && (
                              <div className="flex flex-wrap gap-1.5">
                                {(item.aiVisualAnalysis.primaryColors || [])
                                  .slice(0, 3)
                                  .map((color, idx) => (
                                    <span
                                      key={idx}
                                      className="px-2 py-0.5 rounded-md bg-[#0E1525] border border-white/[0.08] text-[10px] font-medium text-slate-300"
                                    >
                                      {color}
                                    </span>
                                  ))}
                              </div>
                            )}
                          </div>

                          <div className="pt-2.5 border-t border-white/[0.06] space-y-1.5 text-[11px] text-slate-400">
                            <div className="flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                              <span className="truncate">{item?.location || 'Location not listed'}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                              <span>{item?.eventDate || 'Date not listed'}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Transparent AI Breakdown */}
                  <div className="lg:col-span-5 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <ScoreBar label="Visual Similarity" value={match.breakdown?.visualScore} />
                      <ScoreBar label="Semantic Match" value={match.breakdown?.semanticScore} />
                      <ScoreBar label="Location Proximity" value={match.breakdown?.locationScore} />
                      <ScoreBar label="Chronology Fit" value={match.breakdown?.temporalScore} />
                    </div>

                    <div className="rounded-xl bg-[#0E1525] border border-white/[0.07] p-4 text-xs text-slate-300 leading-relaxed">
                      <strong className="text-[#F5F7FB] font-semibold block mb-1.5">
                        Match Reasoning Summary
                      </strong>
                      {match.explanation}
                    </div>

                    <div className="space-y-3">
                      {(match.matchedEvidence || []).length > 0 && (
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                            Observed Matching Evidence
                          </span>
                          <ul className="mt-1.5 space-y-1.5">
                            {match.matchedEvidence.map((ev, idx) => (
                              <li
                                key={idx}
                                className="flex items-start gap-2 text-xs text-slate-300"
                              >
                                <CheckCircle2
                                  className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5"
                                  aria-hidden="true"
                                />
                                <span>{ev}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {(match.discrepancies || []).length > 0 && (
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                            Discrepancies &amp; Unverified Gaps
                          </span>
                          <ul className="mt-1.5 space-y-1.5">
                            {match.discrepancies.map((gap, idx) => (
                              <li
                                key={idx}
                                className="flex items-start gap-2 text-xs text-slate-400"
                              >
                                <AlertTriangle
                                  className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5"
                                  aria-hidden="true"
                                />
                                <span>{gap}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Initiate Ownership Verification Modal */}
      {claimModalMatch && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="claim-modal-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setClaimModalMatch(null);
          }}
          className="fixed inset-0 z-50 bg-[#050811]/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-[#121A2B] rounded-2xl max-w-md w-full shadow-2xl border border-white/[0.1] animate-slide-up">
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-teal-brand" aria-hidden="true" />
                <h3 id="claim-modal-title" className="text-base font-bold text-[#F5F7FB]">
                  Initiate Ownership Verification
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setClaimModalMatch(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-brand"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleStartVerification} className="p-6 space-y-4">
              <p className="text-xs text-slate-300 leading-relaxed">
                FINDORA will generate private verification questions from the sealed identifying
                details of{' '}
                <strong className="text-white">
                  {claimModalMatch.lostItem?.title || 'Lost Item'}
                </strong>{' '}
                and{' '}
                <strong className="text-white">
                  {claimModalMatch.foundItem?.title || 'Found Item'}
                </strong>{' '}
                without exposing answers publicly.
              </p>

              {modalError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-200"
                >
                  {modalError}
                </div>
              )}

              <div>
                <label
                  htmlFor="claimant-full-name"
                  className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1.5"
                >
                  Claimant Full Name *
                </label>
                <input
                  id="claimant-full-name"
                  type="text"
                  required
                  minLength={2}
                  value={claimantName}
                  onChange={(e) => setClaimantName(e.target.value)}
                  placeholder="Person claiming ownership"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0E1525] border border-white/[0.12] text-sm text-[#F5F7FB] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-brand/40 focus:border-teal-brand/50"
                />
              </div>

              <div>
                <label
                  htmlFor="claimant-contact"
                  className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1.5"
                >
                  Claimant Contact (Email / Phone) *
                </label>
                <input
                  id="claimant-contact"
                  type="text"
                  required
                  minLength={3}
                  value={claimantContact}
                  onChange={(e) => setClaimantContact(e.target.value)}
                  placeholder="claimant@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0E1525] border border-white/[0.12] text-sm text-[#F5F7FB] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-brand/40 focus:border-teal-brand/50"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setClaimModalMatch(null)}
                  className="px-4 py-2 rounded-xl border border-white/[0.12] bg-[#192438] text-xs font-semibold text-slate-200 hover:bg-white/[0.08]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={initiating}
                  className="btn-press px-4 py-2 rounded-xl bg-teal-brand hover:bg-[#43C5B6] text-[#081018] text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60"
                >
                  {initiating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Generate Verification Questions
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Match Dismissal */}
      <ConfirmDialog
        open={Boolean(dismissConfirmMatch)}
        variant="danger"
        title="Dismiss Candidate Match?"
        description={
          dismissConfirmMatch
            ? `Dismissing "${dismissConfirmMatch.lostItem?.title || 'Lost Item'} ↔ ${dismissConfirmMatch.foundItem?.title || 'Found Item'}" removes it from active detective candidates. Investigator authorization is required.`
            : ''
        }
        confirmLabel="Dismiss Match"
        loading={dismissing}
        onConfirm={handleConfirmedDismiss}
        onCancel={() => !dismissing && setDismissConfirmMatch(null)}
      />

      {/* Investigator Passcode Prompt for Match Dismissal */}
      {dismissPasscodeMatchId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dismiss-passcode-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setDismissPasscodeMatchId(null);
          }}
          className="fixed inset-0 z-50 bg-[#050811]/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await onDismissMatch(dismissPasscodeMatchId, passcode);
              if (res === true) {
                setDismissPasscodeMatchId(null);
                setDismissPasscodeError('');
              } else if (res === 'PASSCODE_REQUIRED') {
                setDismissPasscodeError('Invalid investigator passcode.');
              }
            }}
            className="bg-[#121A2B] rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-white/[0.1] space-y-4 animate-slide-up"
          >
            <div className="flex items-center justify-between">
              <h3 id="dismiss-passcode-title" className="text-base font-bold text-[#F5F7FB]">
                Investigator Passcode Required
              </h3>
              <button
                type="button"
                aria-label="Close passcode modal"
                onClick={() => setDismissPasscodeMatchId(null)}
                className="p-1 text-slate-400 hover:text-white rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-brand"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {dismissPasscodeError && (
              <p role="alert" className="text-xs text-rose-300 bg-rose-500/15 border border-rose-400/30 rounded-lg px-3 py-2">
                {dismissPasscodeError}
              </p>
            )}
            <div>
              <label
                htmlFor="dismiss-passcode-input"
                className="block text-xs font-semibold text-slate-300 mb-1.5"
              >
                Enter INVESTIGATOR_PASSCODE to dismiss match
              </label>
              <input
                id="dismiss-passcode-input"
                type="password"
                required
                value={passcode}
                onChange={(e) => onPasscodeChange?.(e.target.value)}
                placeholder="Enter passcode"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0E1525] border border-white/[0.12] text-sm text-[#F5F7FB] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-brand/40"
              />
            </div>
            <button
              type="submit"
              className="btn-press w-full py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold"
            >
              Confirm Dismiss Match
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
