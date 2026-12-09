import React, { useState } from 'react';
import {
  ShieldCheck,
  Lock,
  UserCheck,
  CheckCircle2,
  XCircle,
  KeyRound,
  FileCheck2,
  PackageCheck,
  Loader2,
  X,
  AlertTriangle,
  Sparkles,
  Clock,
  ArrowRight,
} from 'lucide-react';
import { api } from '../api/client.js';
import { StatusBadge, DemoBadge } from './StatusBadge.jsx';
import { EmptyState } from './ui/EmptyState.jsx';
import { ListSkeleton } from './ui/Skeletons.jsx';
import { ConfirmDialog } from './ui/ConfirmDialog.jsx';

function formatTimestamp(ts) {
  if (!ts) return null;
  const parsed = new Date(ts);
  if (Number.isNaN(parsed.getTime())) return ts;
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function RecoveryManagementView({
  matches,
  verifications,
  loading,
  onInitiateVerification,
  onRefresh,
  onNavigate,
  passcode = '',
  onPasscodeChange,
  onError,
}) {
  const [stageTab, setStageTab] = useState('all');
  const [claimantModal, setClaimantModal] = useState(null);
  const [answers, setAnswers] = useState({});
  const [submittingAnswers, setSubmittingAnswers] = useState(false);
  const [claimantError, setClaimantError] = useState('');

  const [reviewDossier, setReviewDossier] = useState(null);
  const [loadingDossier, setLoadingDossier] = useState(false);
  const [passcodePromptId, setPasscodePromptId] = useState(null);
  const [dossierError, setDossierError] = useState('');

  const [reviewerName, setReviewerName] = useState('Lead Investigator');
  const [reviewerNotes, setReviewerNotes] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [pendingDecisionConfirm, setPendingDecisionConfirm] = useState(null);

  const [initiateMatchModal, setInitiateMatchModal] = useState(null);
  const [newClaimantName, setNewClaimantName] = useState('');
  const [newClaimantContact, setNewClaimantContact] = useState('');
  const [initiatingClaim, setInitiatingClaim] = useState(false);
  const [initiateError, setInitiateError] = useState('');

  const pendingMatches = matches.filter((m) => m.status === 'pending');
  const verificationPending = verifications.filter(
    (v) => v.status === 'awaiting_claimant_answers' || v.status === 'awaiting_human_review'
  );
  const approvedClaims = verifications.filter((v) => v.status === 'approved');
  const recoveredCases = verifications.filter((v) => v.status === 'recovered');
  const rejectedCases = verifications.filter((v) => v.status === 'rejected');

  async function openClaimantModal(verification) {
    setClaimantError('');
    const initial = {};
    (verification.questions || []).forEach((q) => {
      initial[q.id] = verification.claimantAnswers?.[q.id] || '';
    });
    setAnswers(initial);
    setClaimantModal(verification);
  }

  async function handleSubmitClaimAnswers(e) {
    e.preventDefault();
    if (!claimantModal) return;
    setClaimantError('');

    try {
      setSubmittingAnswers(true);
      await api.submitClaimAnswers(claimantModal.id, answers);
      setClaimantModal(null);
      await onRefresh();
    } catch (err) {
      setClaimantError(err.message || 'Failed to submit answers.');
    } finally {
      setSubmittingAnswers(false);
    }
  }

  async function openModeratorDossier(verificationId, providedPasscode = passcode) {
    setDossierError('');
    try {
      setLoadingDossier(true);
      const res = await api.getReviewDossier(verificationId, providedPasscode);
      setReviewDossier(res.dossier);
      setPasscodePromptId(null);
      setReviewerNotes(res.dossier.reviewerNotes || '');
    } catch (err) {
      if (err.code === 'INVALID_INVESTIGATOR_PASSCODE') {
        setPasscodePromptId(verificationId);
        setDossierError('Investigator passcode required to unlock protected evidence.');
      } else {
        const msg = err.message || 'Could not load review dossier.';
        setDossierError(msg);
        onError?.(msg);
      }
    } finally {
      setLoadingDossier(false);
    }
  }

  async function executeHumanDecision(decision) {
    if (!reviewDossier) return;
    setDossierError('');

    try {
      setSubmittingReview(true);
      await api.reviewVerification(
        reviewDossier.id,
        {
          decision,
          reviewerName: reviewerName.trim() || 'Human Investigator',
          reviewerNotes: reviewerNotes.trim(),
        },
        passcode
      );
      setPendingDecisionConfirm(null);
      setReviewDossier(null);
      await onRefresh();
    } catch (err) {
      setPendingDecisionConfirm(null);
      setDossierError(err.message || 'Failed to record review decision.');
    } finally {
      setSubmittingReview(false);
    }
  }

  const tabs = [
    {
      id: 'all',
      label: 'All Pipeline',
      count:
        pendingMatches.length +
        verificationPending.length +
        approvedClaims.length +
        recoveredCases.length,
    },
    { id: 'pending_matches', label: 'Pending Matches', count: pendingMatches.length },
    { id: 'verification_pending', label: 'Verification Pending', count: verificationPending.length },
    { id: 'approved', label: 'Approved Claims', count: approvedClaims.length },
    { id: 'recovered', label: 'Recovered Cases', count: recoveredCases.length },
    { id: 'rejected', label: 'Rejected Archive', count: rejectedCases.length },
  ];

  const showPendingMatches = stageTab === 'all' || stageTab === 'pending_matches';
  const showVerifications = stageTab !== 'pending_matches';

  const filteredVerifications =
    stageTab === 'all'
      ? [...verificationPending, ...approvedClaims, ...recoveredCases]
      : stageTab === 'verification_pending'
        ? verificationPending
        : stageTab === 'approved'
          ? approvedClaims
          : stageTab === 'rejected'
            ? rejectedCases
            : recoveredCases;

  const confirmConfig =
    pendingDecisionConfirm === 'approve'
      ? {
          variant: 'primary',
          title: 'Approve Ownership Claim?',
          description: `Approving "${reviewDossier?.claimantName || 'this claimant'}" authorizes item handover preparation. You will still mark recovery once handover is physically completed.`,
          confirmLabel: 'Confirm Approval',
        }
      : pendingDecisionConfirm === 'reject'
        ? {
            variant: 'danger',
            title: 'Reject Ownership Claim?',
            description: `Rejecting "${reviewDossier?.claimantName || 'this claimant'}" archives this verification permanently as rejected and keeps the item protected.`,
            confirmLabel: 'Confirm Rejection',
          }
        : pendingDecisionConfirm === 'mark_recovered'
          ? {
              variant: 'success',
              title: 'Confirm Handover & Mark Recovered?',
              description: `Marking "${reviewDossier?.claimantName || 'this claim'}" recovered permanently closes both linked Lost and Found reports.`,
              confirmLabel: 'Mark Recovered',
            }
          : null;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header & Stage Pipeline Tabs */}
      <section className="surface-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#F5F7FB]">
              Recovery Governance Pipeline
            </h2>
            <p className="text-xs sm:text-sm text-slate-400">
              Private challenges shield original item details until a human investigator inspects
              evidence and signs off on handover.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/25 self-start">
            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Human-in-the-Loop Enforced
          </span>
        </div>

        {/* 4-Step Visual Governance Flow */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          {[
            { step: '1. Match Pair', val: pendingMatches.length, color: 'text-periwinkle-brand' },
            { step: '2. Challenge Q&A', val: verificationPending.length, color: 'text-amber-300' },
            { step: '3. Approved Claims', val: approvedClaims.length, color: 'text-teal-brand' },
            { step: '4. Recovered', val: recoveredCases.length, color: 'text-emerald-300' },
          ].map((s) => (
            <div
              key={s.step}
              className="rounded-xl bg-[#0E1525] border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between"
            >
              <span className="text-slate-400 font-medium">{s.step}</span>
              <span className={`font-mono font-bold text-sm ${s.color}`}>{s.val}</span>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter recovery stage">
          {tabs.map((t) => {
            const active = stageTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStageTab(t.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-brand ${
                  active
                    ? 'bg-teal-brand/15 text-teal-brand border border-teal-brand/30'
                    : 'bg-[#192438] text-slate-400 border border-white/[0.06] hover:text-slate-200'
                }`}
              >
                <span>{t.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                    active
                      ? 'bg-teal-brand/25 text-teal-brand'
                      : 'bg-[#0E1525] text-slate-300'
                  }`}
                >
                  {t.count}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {loading ? (
        <ListSkeleton count={3} />
      ) : (
        <div className="space-y-6">
          {/* Verification & Recovery Cases */}
          {showVerifications && filteredVerifications.length > 0 && (
            <div className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 px-1">
                {stageTab === 'rejected'
                  ? 'Rejected Claims Archive'
                  : 'Ownership Verifications & Recoveries'}
              </h3>
              {filteredVerifications.map((v) => (
                <article
                  key={v.id}
                  className="surface-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-all hover:border-white/[0.14]"
                >
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={v.status} />
                      {v.isDemo && <DemoBadge />}
                      <span className="text-xs font-mono text-slate-500">#{v.id.slice(0, 8)}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                      <span className="font-bold text-[#F5F7FB]">
                        Claimant: {v.claimantName}
                      </span>
                      <span className="text-xs text-slate-400">
                        Case Pair <span className="font-mono text-slate-300">#{v.matchId?.slice(0, 8)}</span>
                      </span>
                    </div>

                    {/* Real recorded timestamps */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                      {v.createdAt && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-slate-500" aria-hidden="true" />
                          Opened {formatTimestamp(v.createdAt)}
                        </span>
                      )}
                      {v.answersSubmittedAt && (
                        <span className="inline-flex items-center gap-1 text-periwinkle-brand">
                          <ArrowRight className="w-3 h-3" aria-hidden="true" />
                          Answers submitted {formatTimestamp(v.answersSubmittedAt)}
                        </span>
                      )}
                      {v.reviewedAt && (
                        <span className="inline-flex items-center gap-1 text-teal-brand">
                          <ArrowRight className="w-3 h-3" aria-hidden="true" />
                          Reviewed {formatTimestamp(v.reviewedAt)}
                        </span>
                      )}
                      {v.recoveredAt && (
                        <span className="inline-flex items-center gap-1 text-emerald-300">
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                          Recovered {formatTimestamp(v.recoveredAt)}
                        </span>
                      )}
                    </div>

                    {v.aiEvaluation && (
                      <p className="text-xs text-slate-300 leading-relaxed">
                        AI Alignment Assessment:{' '}
                        <span className="font-mono font-bold text-teal-brand">
                          {v.aiEvaluation.overallAlignmentScore}%
                        </span>{' '}
                        — {v.aiEvaluation.recommendationSummary}
                      </p>
                    )}

                    {v.reviewerNotes && (
                      <p className="text-xs text-slate-300 bg-[#0E1525] border border-white/[0.06] px-3 py-2 rounded-lg">
                        <strong className="text-slate-200">
                          {v.reviewedBy || 'Investigator'}:
                        </strong>{' '}
                        {v.reviewerNotes}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {v.status === 'awaiting_claimant_answers' && (
                      <button
                        type="button"
                        onClick={() => openClaimantModal(v)}
                        className="btn-press inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-brand hover:bg-[#43C5B6] text-[#081018] text-xs font-bold shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-brand"
                      >
                        <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                        Answer Verification Questions
                      </button>
                    )}

                    {(v.status === 'awaiting_human_review' ||
                      v.status === 'approved' ||
                      v.status === 'recovered') && (
                      <button
                        type="button"
                        onClick={() => openModeratorDossier(v.id)}
                        disabled={loadingDossier}
                        className="btn-press inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#192438] hover:bg-[#21304A] border border-white/[0.1] text-[#F5F7FB] text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-brand disabled:opacity-60"
                      >
                        <Lock className="w-3.5 h-3.5 text-teal-brand" aria-hidden="true" />
                        {v.status === 'recovered' ? 'View Audit Dossier' : 'Investigator Review'}
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Pending Matches Waiting Verification */}
          {showPendingMatches && pendingMatches.length > 0 && (
            <div className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 px-1">
                Matches Awaiting Verification Initiation
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pendingMatches.map((m) => (
                  <article
                    key={m.id}
                    className="surface-card p-5 flex flex-col justify-between gap-4 hover:border-white/[0.14] transition-all"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <StatusBadge status={m.status} />
                        <span className="font-mono font-bold text-sm text-teal-brand">
                          {m.overallScore}% Score
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-[#F5F7FB]">
                        {m.lostItem?.title || 'Lost Item'} ↔ {m.foundItem?.title || 'Found Item'}
                      </h4>
                      <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                        {m.explanation}
                      </p>
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => onNavigate('detective')}
                        className="text-xs font-semibold text-slate-400 hover:text-teal-brand transition-colors"
                      >
                        View Evidence
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setInitiateError('');
                          setNewClaimantName('');
                          setNewClaimantContact('');
                          setInitiateMatchModal(m);
                        }}
                        className="btn-press px-3.5 py-2 rounded-xl bg-teal-brand hover:bg-[#43C5B6] text-[#081018] text-xs font-bold"
                      >
                        Start Verification
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}

          {/* Empty State */}
          {((!showVerifications || filteredVerifications.length === 0) &&
            (!showPendingMatches || pendingMatches.length === 0)) && (
            <EmptyState
              icon={FileCheck2}
              imageSrc="/images/showcase/watch-bottle.jpg"
              imageAlt="Illustrative reference photo of personal items awaiting verification"
              title="No Cases in This Recovery Stage"
              description="Run AI Detective on lost and found reports to discover candidate pairs and initiate private ownership verification."
              actions={
                <button
                  type="button"
                  onClick={() => onNavigate('detective')}
                  className="btn-press px-4 py-2 rounded-xl bg-teal-brand hover:bg-[#43C5B6] text-[#081018] text-xs font-bold"
                >
                  Open AI Detective
                </button>
              }
            />
          )}
        </div>
      )}

      {/* Claimant Verification Modal (NEVER exposes protected original answers) */}
      {claimantModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="claimant-modal-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setClaimantModal(null);
          }}
          className="fixed inset-0 z-50 bg-[#050811]/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-[#121A2B] rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-white/[0.1] animate-slide-up">
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08] sticky top-0 bg-[#121A2B] z-10">
              <div>
                <h3 id="claimant-modal-title" className="text-base font-bold text-[#F5F7FB]">
                  Private Ownership Verification
                </h3>
                <p className="text-xs text-slate-400">Claimant: {claimantModal.claimantName}</p>
              </div>
              <button
                type="button"
                aria-label="Close verification modal"
                onClick={() => setClaimantModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-brand"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitClaimAnswers} className="p-6 space-y-4">
              <div className="rounded-xl bg-[#0E1525] border border-periwinkle-brand/30 p-3.5 text-xs text-slate-300 flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-periwinkle-brand shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Answer these private questions carefully. Responses are evaluated against sealed
                  identifying details and reviewed by a human investigator before any approval.
                </span>
              </div>

              {claimantError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-200"
                >
                  {claimantError}
                </div>
              )}

              {(claimantModal.questions || []).map((q, idx) => (
                <div key={q.id} className="space-y-1.5">
                  <label
                    htmlFor={`claim-q-${q.id}`}
                    className="block text-xs font-semibold text-slate-200"
                  >
                    Q{idx + 1}. {q.prompt}
                  </label>
                  <input
                    id={`claim-q-${q.id}`}
                    type="text"
                    required
                    value={answers[q.id] || ''}
                    onChange={(e) => setAnswers((p) => ({ ...p, [q.id]: e.target.value }))}
                    placeholder="Enter your answer..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0E1525] border border-white/[0.12] text-sm text-[#F5F7FB] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-brand/40"
                  />
                </div>
              ))}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setClaimantModal(null)}
                  className="px-4 py-2 rounded-xl border border-white/[0.12] bg-[#192438] text-xs font-semibold text-slate-200 hover:bg-white/[0.08]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingAnswers}
                  className="btn-press px-4 py-2 rounded-xl bg-teal-brand hover:bg-[#43C5B6] text-[#081018] text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60"
                >
                  {submittingAnswers && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Submit Verification Answers
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Investigator Passcode Modal */}
      {passcodePromptId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="passcode-modal-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setPasscodePromptId(null);
          }}
          className="fixed inset-0 z-50 bg-[#050811]/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await openModeratorDossier(passcodePromptId, passcode);
            }}
            className="bg-[#121A2B] rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-white/[0.1] space-y-4 animate-slide-up"
          >
            <div className="flex items-center justify-between">
              <h3 id="passcode-modal-title" className="text-base font-bold text-[#F5F7FB]">
                Investigator Access Required
              </h3>
              <button
                type="button"
                aria-label="Close passcode prompt"
                onClick={() => setPasscodePromptId(null)}
                className="p-1 text-slate-400 hover:text-white rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-brand"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {dossierError && (
              <p
                role="alert"
                className="text-xs text-rose-300 bg-rose-500/15 border border-rose-400/30 rounded-lg px-3 py-2"
              >
                {dossierError}
              </p>
            )}
            <div>
              <label
                htmlFor="investigator-passcode-input"
                className="block text-xs font-semibold text-slate-300 mb-1.5"
              >
                Enter INVESTIGATOR_PASSCODE
              </label>
              <input
                id="investigator-passcode-input"
                type="password"
                required
                value={passcode}
                onChange={(e) => onPasscodeChange?.(e.target.value)}
                placeholder="Enter INVESTIGATOR_PASSCODE"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0E1525] border border-white/[0.12] text-sm text-[#F5F7FB] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-brand/40"
              />
            </div>
            <button
              type="submit"
              disabled={loadingDossier}
              className="btn-press w-full py-2.5 rounded-xl bg-teal-brand hover:bg-[#43C5B6] text-[#081018] text-xs font-bold disabled:opacity-60"
            >
              {loadingDossier ? 'Unlocking...' : 'Unlock Protected Dossier'}
            </button>
          </form>
        </div>
      )}

      {/* Human Moderator Review Dossier Modal */}
      {reviewDossier && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-dossier-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !pendingDecisionConfirm) setReviewDossier(null);
          }}
          className="fixed inset-0 z-50 bg-[#050811]/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-[#121A2B] rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-white/[0.1] animate-slide-up">
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08] sticky top-0 bg-[#121A2B] z-10">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={reviewDossier.status} />
                  <span className="text-xs font-mono text-slate-400">
                    Human Governance Dossier
                  </span>
                </div>
                <h3 id="review-dossier-title" className="text-lg font-bold text-[#F5F7FB] mt-1">
                  Ownership Verification Audit — {reviewDossier.claimantName}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close review dossier"
                onClick={() => setReviewDossier(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-brand"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {dossierError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-200"
                >
                  {dossierError}
                </div>
              )}

              {/* Protected Original Vault Evidence */}
              <div className="rounded-2xl bg-[#0A0F1C] p-4 border border-white/[0.08] space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-brand">
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  Protected Original Information (Investigator View Only)
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-[#121A2B] p-3.5 border border-rose-400/20">
                    <span className="text-rose-300 font-semibold block mb-1">
                      Lost Report Private Details
                    </span>
                    <p className="text-slate-200 leading-relaxed">
                      {reviewDossier.expectedPrivateContext?.lostPrivateDetails || 'None provided'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#121A2B] p-3.5 border border-teal-brand/20">
                    <span className="text-teal-brand font-semibold block mb-1">
                      Found Report Private Observations
                    </span>
                    <p className="text-slate-200 leading-relaxed">
                      {reviewDossier.expectedPrivateContext?.foundPrivateObservations ||
                        'None provided'}
                    </p>
                  </div>
                </div>
              </div>

              {/* AI Advisory Audit Summary */}
              {reviewDossier.aiEvaluation && (
                <div className="rounded-2xl border border-periwinkle-brand/30 bg-periwinkle-brand/10 p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-periwinkle-brand inline-flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                      Advisory Alignment Audit (Human Approval Mandatory)
                    </span>
                    <span className="font-mono font-bold text-sm text-[#F5F7FB]">
                      {reviewDossier.aiEvaluation.overallAlignmentScore}% Alignment
                    </span>
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    {reviewDossier.aiEvaluation.recommendationSummary}
                  </p>
                </div>
              )}

              {/* Question-by-Question Comparison */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Claimant Answers vs. Protected Evidence
                </h4>
                {(reviewDossier.questions || []).map((q, idx) => {
                  const evalItem = reviewDossier.aiEvaluation?.questionEvaluations?.find(
                    (e) => e.questionId === q.id
                  );
                  return (
                    <div
                      key={q.id}
                      className="rounded-xl border border-white/[0.08] bg-[#0E1525] p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#F5F7FB]">
                          Q{idx + 1}. {q.prompt}
                        </span>
                        {evalItem && (
                          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/[0.06] text-slate-200 border border-white/[0.08] capitalize">
                            {evalItem.verdict} ({evalItem.alignmentScore}%)
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-300">
                        <strong className="text-slate-200">Claimant answered:</strong>{' '}
                        {reviewDossier.claimantAnswers?.[q.id] || 'No answer submitted'}
                      </p>
                      {evalItem?.note && (
                        <p className="text-[11px] text-slate-400">{evalItem.note}</p>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Human Approval Controls */}
              {reviewDossier.status !== 'recovered' && reviewDossier.status !== 'rejected' && (
                <div className="rounded-2xl border border-white/[0.08] bg-[#0E1525] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    Human Investigator Sign-Off Required
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="reviewer-name-input" className="sr-only">
                        Reviewer name
                      </label>
                      <input
                        id="reviewer-name-input"
                        type="text"
                        value={reviewerName}
                        onChange={(e) => setReviewerName(e.target.value)}
                        placeholder="Reviewer name"
                        className="w-full px-3 py-2.5 rounded-xl bg-[#121A2B] border border-white/[0.12] text-xs text-[#F5F7FB] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-brand/40"
                      />
                    </div>
                    <div>
                      <label htmlFor="reviewer-notes-input" className="sr-only">
                        Verification notes or handover location
                      </label>
                      <input
                        id="reviewer-notes-input"
                        type="text"
                        value={reviewerNotes}
                        onChange={(e) => setReviewerNotes(e.target.value)}
                        placeholder="Verification notes / handover location..."
                        className="w-full px-3 py-2.5 rounded-xl bg-[#121A2B] border border-white/[0.12] text-xs text-[#F5F7FB] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-brand/40"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={submittingReview}
                      onClick={() => setPendingDecisionConfirm('reject')}
                      className="btn-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-400/30 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25 text-xs font-semibold disabled:opacity-60"
                    >
                      <XCircle className="w-4 h-4" aria-hidden="true" />
                      Reject Claim
                    </button>
                    {reviewDossier.status === 'awaiting_human_review' && (
                      <button
                        type="button"
                        disabled={submittingReview}
                        onClick={() => setPendingDecisionConfirm('approve')}
                        className="btn-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-periwinkle-brand hover:bg-[#5E86F5] text-[#081018] text-xs font-bold disabled:opacity-60"
                      >
                        <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                        Approve Claim
                      </button>
                    )}
                    {reviewDossier.status === 'approved' && (
                      <button
                        type="button"
                        disabled={submittingReview}
                        onClick={() => setPendingDecisionConfirm('mark_recovered')}
                        className="btn-press inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-[#05140E] text-xs font-bold disabled:opacity-60"
                      >
                        <PackageCheck className="w-4 h-4" aria-hidden="true" />
                        Confirm Handover &amp; Mark Recovered
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dangerous Action Confirmation Modal */}
      <ConfirmDialog
        open={Boolean(confirmConfig)}
        variant={confirmConfig?.variant || 'primary'}
        title={confirmConfig?.title || ''}
        description={confirmConfig?.description || ''}
        confirmLabel={confirmConfig?.confirmLabel || 'Confirm'}
        loading={submittingReview}
        onConfirm={() => pendingDecisionConfirm && executeHumanDecision(pendingDecisionConfirm)}
        onCancel={() => !submittingReview && setPendingDecisionConfirm(null)}
      />

      {/* Pending Match Claimant Details Modal */}
      {initiateMatchModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="recovery-initiate-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setInitiateMatchModal(null);
          }}
          className="fixed inset-0 z-50 bg-[#050811]/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-[#121A2B] rounded-2xl max-w-md w-full shadow-2xl border border-white/[0.1] animate-slide-up">
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
              <h3 id="recovery-initiate-title" className="text-base font-bold text-[#F5F7FB]">
                Start Ownership Verification
              </h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setInitiateMatchModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white/[0.08] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setInitiateError('');
                try {
                  setInitiatingClaim(true);
                  await onInitiateVerification({
                    matchId: initiateMatchModal.id,
                    claimantName: newClaimantName.trim(),
                    claimantContact: newClaimantContact.trim(),
                  });
                  setInitiateMatchModal(null);
                } catch (err) {
                  setInitiateError(err.message || 'Failed to initiate verification.');
                } finally {
                  setInitiatingClaim(false);
                }
              }}
              className="p-6 space-y-4"
            >
              <p className="text-xs text-slate-300 leading-relaxed">
                Enter the claimant&apos;s name and contact details to generate private verification
                questions for{' '}
                <strong className="text-white">
                  {initiateMatchModal.foundItem?.title || 'Found Item'}
                </strong>
                .
              </p>
              {initiateError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-200"
                >
                  {initiateError}
                </div>
              )}
              <div>
                <label
                  htmlFor="recovery-claimant-name"
                  className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1.5"
                >
                  Claimant Full Name *
                </label>
                <input
                  id="recovery-claimant-name"
                  type="text"
                  required
                  minLength={2}
                  value={newClaimantName}
                  onChange={(e) => setNewClaimantName(e.target.value)}
                  placeholder="Person claiming ownership"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0E1525] border border-white/[0.12] text-sm text-[#F5F7FB] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-brand/40"
                />
              </div>
              <div>
                <label
                  htmlFor="recovery-claimant-contact"
                  className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1.5"
                >
                  Claimant Contact (Email / Phone) *
                </label>
                <input
                  id="recovery-claimant-contact"
                  type="text"
                  required
                  minLength={3}
                  value={newClaimantContact}
                  onChange={(e) => setNewClaimantContact(e.target.value)}
                  placeholder="claimant@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0E1525] border border-white/[0.12] text-sm text-[#F5F7FB] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-brand/40"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setInitiateMatchModal(null)}
                  className="px-4 py-2 rounded-xl border border-white/[0.12] bg-[#192438] text-xs font-semibold text-slate-200 hover:bg-white/[0.08]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={initiatingClaim}
                  className="btn-press px-4 py-2 rounded-xl bg-teal-brand hover:bg-[#43C5B6] text-[#081018] text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60"
                >
                  {initiatingClaim && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Generate Questions
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
