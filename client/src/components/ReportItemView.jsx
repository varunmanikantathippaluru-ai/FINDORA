import React, { useState, useRef } from 'react';
import {
  UploadCloud,
  Lock,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  X,
  Calendar,
  MapPin,
  Tag,
  UserCheck,
  Loader2,
  Shield,
} from 'lucide-react';
import { api } from '../api/client.js';

const CATEGORIES = [
  'Electronics',
  'Bags & Luggage',
  'Wallets & IDs',
  'Keys & Access',
  'Jewelry & Watches',
  'Clothing & Accessories',
  'Drinkware & Gear',
  'Documents',
  'Other',
];

export function ReportItemView({ mode = 'lost', onCreated, onNavigate }) {
  const isLost = mode === 'lost';
  const fileInputRef = useRef(null);

  const [form, setForm] = useState({
    title: '',
    category: 'Electronics',
    description: '',
    eventDate: new Date().toISOString().slice(0, 10),
    location: '',
    privateText: '',
    reporterName: '',
    reporterContact: '',
  });
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [runAutoMatch, setRunAutoMatch] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [stageStep, setStageStep] = useState(0);
  const [stageText, setStageText] = useState('');
  const [error, setError] = useState('');
  const [resultSummary, setResultSummary] = useState(null);

  function handleFileSelect(file) {
    setError('');
    if (!file) return;

    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setError('Please upload a valid JPEG, PNG, or WebP photograph.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('Photograph must be under 4 MB.');
      return;
    }

    setImageFile(file);
    const reader = new FileReader();
    reader.onload = (e) => setImagePreview(e.target?.result || null);
    reader.readAsDataURL(file);
  }

  function clearImage() {
    setImageFile(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setResultSummary(null);

    const submittedPreview = imagePreview;
    const fd = new FormData();
    fd.append('title', form.title.trim());
    fd.append('category', form.category);
    fd.append('description', form.description.trim());
    fd.append('eventDate', form.eventDate);
    fd.append('location', form.location.trim());
    fd.append(isLost ? 'privateDetails' : 'privateObservations', form.privateText.trim());
    fd.append('reporterName', form.reporterName.trim());
    fd.append('reporterContact', form.reporterContact.trim());
    if (imageFile) {
      fd.append('image', imageFile);
    }

    try {
      setSubmitting(true);
      setStageStep(1);
      setStageText('Running FINDORA Visual Item Analysis & saving extracted profile...');
      const resp = isLost
        ? await api.createLostReport(fd)
        : await api.createFoundReport(fd);

      const createdItem = resp.item;
      let matchResult = null;

      if (runAutoMatch) {
        setStageStep(2);
        setStageText('Running Intelligent Match Engine across opposite reports...');
        try {
          matchResult = await api.investigateItem(createdItem.id);
        } catch (matchErr) {
          console.warn('Auto-match skipped:', matchErr.message);
        }
      }

      setStageStep(3);
      setResultSummary({
        item: createdItem,
        submittedPreview,
        matchesFound: matchResult?.matches?.length || 0,
        possibleDuplicates: resp.possibleDuplicates || [],
        duplicateWarning: resp.duplicateWarning || null,
      });

      setForm({
        title: '',
        category: 'Electronics',
        description: '',
        eventDate: new Date().toISOString().slice(0, 10),
        location: '',
        privateText: '',
        reporterName: '',
        reporterContact: '',
      });
      clearImage();
      await onCreated?.(createdItem, matchResult, submittedPreview);
    } catch (err) {
      setError(err.message || 'Failed to submit report.');
    } finally {
      setSubmitting(false);
      setStageStep(0);
      setStageText('');
    }
  }

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl bg-[#0A0F1C] border border-slate-700/80 text-sm text-[#F5F7FB] placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-[#54D6C7]/40 focus:border-[#54D6C7] transition-colors';

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-fade-in">
      <div className="surface-card p-6 sm:p-7">
        {/* Guided Intake Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-800">
          <div>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide border ${
                isLost
                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                  : 'bg-[#54D6C7]/15 text-[#7AE4D8] border-[#54D6C7]/35'
              }`}
            >
              {isLost ? 'LOST ITEM INTAKE' : 'FOUND ITEM INTAKE'}
            </span>
            <h2 className="text-xl font-display font-bold text-[#F5F7FB] mt-2">
              {isLost ? 'Report a Lost Item' : 'Report a Found Item'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              {isLost
                ? 'Share public appearance details and seal private identifying clues only the owner knows.'
                : 'Analyze an optional temporary photo and record private observations to verify the true owner.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 shrink-0">
            <span className="px-2.5 py-1 rounded-lg bg-[#192438] border border-slate-700/70 text-slate-200 font-medium">
              1. Item Details
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#192438] border border-slate-700/70 text-slate-200 font-medium">
              2. Temp Photo
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#192438] border border-[#54D6C7]/35 text-[#54D6C7] font-medium">
              3. Sealed Proof
            </span>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-xl bg-rose-500/15 border border-rose-500/35 p-4 flex items-start gap-3 text-sm text-rose-200 animate-slide-up"
          >
            <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Submission Progress Bar */}
        {submitting && (
          <div className="mt-5 rounded-xl bg-[#192438] border border-[#54D6C7]/35 p-4 space-y-2 animate-fade-in">
            <div className="flex items-center justify-between text-xs font-medium text-[#7AE4D8]">
              <span className="inline-flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                {stageText}
              </span>
              <span className="font-mono">{stageStep === 2 ? '85%' : '45%'}</span>
            </div>
            <div className="h-1.5 rounded-full bg-[#0A0F1C] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#7298FF] to-[#54D6C7] transition-all duration-300"
                style={{ width: stageStep === 2 ? '85%' : '45%' }}
              />
            </div>
          </div>
        )}

        {/* Success Confirmation */}
        {resultSummary && (
          <div className="mt-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 p-5 space-y-3 animate-slide-up">
            <div className="flex items-start gap-3">
              {resultSummary.submittedPreview && (
                <img
                  src={resultSummary.submittedPreview}
                  alt={`Uploaded photo of ${resultSummary.item.title}`}
                  className="w-16 h-16 rounded-xl object-cover border border-emerald-500/40 shrink-0"
                />
              )}
              <div className="space-y-1 flex-1 min-w-0">
                <div className="flex items-center gap-2 text-emerald-300 font-semibold text-sm">
                  <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    Report &ldquo;{resultSummary.item.title}&rdquo; saved
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  {resultSummary.item.photoAnalyzed || resultSummary.item.aiVisualAnalysis?.analyzedWithImage
                    ? 'Photograph analyzed by FINDORA Visual Intelligence and discarded server-side.'
                    : 'Text profile analyzed and saved safely.'}
                </p>
              </div>
            </div>

            {resultSummary.item.aiVisualAnalysis?.summary && (
              <p className="text-xs text-slate-200 bg-[#0A0F1C]/80 rounded-xl p-3 border border-slate-800">
                <strong className="font-semibold text-[#54D6C7]">Visual Item Analysis:</strong>{' '}
                {resultSummary.item.aiVisualAnalysis.summary}
              </p>
            )}

            {resultSummary.item.aiAnalysisStatus === 'failed' && (
              <p className="text-xs text-amber-200 bg-amber-500/15 rounded-xl p-3 border border-amber-500/30">
                Visual Item Analysis was unavailable right now; your report details were saved
                safely.
              </p>
            )}

            {resultSummary.duplicateWarning && (
              <div
                role="status"
                className="text-xs text-amber-200 bg-amber-500/15 rounded-xl p-3 border border-amber-500/30 space-y-1"
              >
                <p className="font-semibold text-amber-100">{resultSummary.duplicateWarning}</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {resultSummary.possibleDuplicates.map((dup) => (
                    <li key={dup.id}>
                      {dup.title} ({dup.eventDate} · {dup.location})
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-emerald-300 font-medium">
                AI Detective scan completed: {resultSummary.matchesFound} candidate match(es)
                surfaced.
              </p>
              {onNavigate && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('registry')}
                    className="px-3.5 py-1.5 rounded-xl border border-slate-700 bg-[#192438] text-xs font-semibold text-slate-200 hover:text-white"
                  >
                    View in Items Registry
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('detective')}
                    className="px-3.5 py-1.5 rounded-xl bg-[#54D6C7] text-[#0A0F1C] text-xs font-bold hover:bg-[#3fc4b4]"
                  >
                    Open AI Detective
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Public Details */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="report-title"
                  className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5"
                >
                  Item Name *
                </label>
                <input
                  id="report-title"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder={isLost ? 'e.g., Space Grey MacBook Pro 14"' : 'e.g., Silver Laptop in Sleeve'}
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="report-category"
                  className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5"
                >
                  <span className="inline-flex items-center gap-1">
                    <Tag className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" /> Category *
                  </span>
                </label>
                <select
                  id="report-category"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className={inputClass}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="report-date"
                  className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5"
                >
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />{' '}
                    {isLost ? 'Date Lost *' : 'Date Found *'}
                  </span>
                </label>
                <input
                  id="report-date"
                  type="date"
                  required
                  value={form.eventDate}
                  onChange={(e) => setForm({ ...form, eventDate: e.target.value })}
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="report-location"
                  className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5"
                >
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />{' '}
                    {isLost ? 'Location Lost *' : 'Location Found *'}
                  </span>
                </label>
                <input
                  id="report-location"
                  type="text"
                  required
                  minLength={2}
                  maxLength={200}
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  placeholder="e.g., Central Station Platform 3"
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="report-description"
                  className="block text-xs font-semibold text-slate-300 uppercase tracking-wider"
                >
                  Public Description *
                </label>
                <span className="text-[11px] font-mono text-slate-400">
                  {form.description.length}/1500
                </span>
              </div>
              <textarea
                id="report-description"
                required
                minLength={10}
                maxLength={1500}
                rows={4}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder={
                  isLost
                    ? 'Describe outer appearance, size, color, carrying case, and circumstances (avoid posting secret contents here)...'
                    : 'Describe general appearance and where it was discovered without revealing secret interior contents...'
                }
                className={inputClass}
              />
              <div className="flex items-center justify-between mt-1 text-[11px]">
                <span className="text-slate-400">
                  Shown publicly for search &amp; matching—exclude secret ownership details.
                </span>
                {form.description.length > 0 && form.description.trim().length < 10 && (
                  <span className="text-amber-300 font-medium">Min 10 characters</span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label
                  htmlFor="report-name"
                  className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5"
                >
                  <span className="inline-flex items-center gap-1">
                    <UserCheck className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" /> Your
                    Name *
                  </span>
                </label>
                <input
                  id="report-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={form.reporterName}
                  onChange={(e) => setForm({ ...form, reporterName: e.target.value })}
                  placeholder="Full name or desk staff name"
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="report-contact"
                  className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5"
                >
                  Private Contact *
                </label>
                <input
                  id="report-contact"
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  value={form.reporterContact}
                  onChange={(e) => setForm({ ...form, reporterContact: e.target.value })}
                  placeholder="Email or phone (protected)"
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          {/* Right Column: Ephemeral Photo & Sealed Vault */}
          <div className="lg:col-span-5 space-y-5">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Evidence Photograph (Optional · Max 4 MB)
              </label>

              {!imagePreview ? (
                <div
                  role="button"
                  tabIndex={0}
                  aria-label="Upload temporary evidence photograph"
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragEnter={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    handleFileSelect(e.dataTransfer.files?.[0]);
                  }}
                  className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7] ${
                    dragActive
                      ? 'border-[#54D6C7] bg-[#54D6C7]/10'
                      : 'border-slate-700 bg-[#0A0F1C]/60 hover:border-[#54D6C7]/70 hover:bg-[#192438]/50'
                  }`}
                >
                  <UploadCloud className="w-8 h-8 text-[#54D6C7] mx-auto mb-2" aria-hidden="true" />
                  <p className="text-sm font-medium text-[#F5F7FB]">
                    Drop photo here or click to browse
                  </p>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    JPEG, PNG, or WebP. Analyzed in memory by FINDORA Visual Intelligence to extract
                    visual traits—photos are discarded immediately and never permanently stored.
                  </p>
                </div>
              ) : (
                <div className="relative rounded-2xl overflow-hidden border border-slate-700 bg-[#0A0F1C]">
                  <img
                    src={imagePreview}
                    alt="Temporary evidence preview"
                    className="w-full h-48 object-cover"
                  />
                  <button
                    type="button"
                    onClick={clearImage}
                    aria-label="Remove uploaded photo"
                    className="absolute top-2.5 right-2.5 p-1.5 rounded-full bg-[#0A0F1C]/85 text-white hover:bg-rose-600 transition-colors"
                    title="Remove photo"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <div className="px-3.5 py-2 bg-[#121A2B] border-t border-slate-800 text-xs text-slate-300 flex items-center justify-between gap-2">
                    <span className="truncate">{imageFile?.name}</span>
                    <span className="text-[11px] text-[#54D6C7] font-mono shrink-0">
                      {Math.round((imageFile?.size || 0) / 1024)} KB · Ephemeral
                    </span>
                  </div>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => handleFileSelect(e.target.files?.[0])}
                className="hidden"
              />
            </div>

            {/* Protected Private Vault */}
            <div className="rounded-2xl bg-[#0A0F1C] p-4 border border-[#54D6C7]/30 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="report-private"
                  className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#54D6C7]"
                >
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  {isLost ? 'Private Identifying Characteristics *' : 'Private Observations *'}
                </label>
                <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-[#54D6C7]/15 text-[#7AE4D8] border border-[#54D6C7]/30">
                  <Shield className="w-2.5 h-2.5" aria-hidden="true" />
                  Sealed Vault
                </span>
              </div>
              <p id="report-private-help" className="text-xs text-slate-300 leading-relaxed">
                Never exposed publicly. Used exclusively by FINDORA to generate ownership
                verification questions for human-reviewed claims.
              </p>
              <textarea
                id="report-private"
                aria-describedby="report-private-help"
                required
                minLength={5}
                maxLength={1500}
                rows={4}
                value={form.privateText}
                onChange={(e) => setForm({ ...form, privateText: e.target.value })}
                placeholder={
                  isLost
                    ? 'e.g., Engraved initials "A.M." on inside clasp, sticker under cover, items in front pocket...'
                    : 'e.g., Specific items inside inner pocket, lockscreen wallpaper, hidden serial prefix...'
                }
                className="w-full px-3 py-2.5 rounded-xl bg-[#121A2B] border border-slate-700/80 text-sm text-[#F5F7FB] placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-[#54D6C7]/40 focus:border-[#54D6C7]"
              />
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  {form.privateText.length > 0 && form.privateText.trim().length < 5
                    ? 'Enter at least 5 characters'
                    : 'Protected server-side'}
                </span>
                <span className="font-mono">{form.privateText.length}/1500</span>
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={runAutoMatch}
                onChange={(e) => setRunAutoMatch(e.target.checked)}
                className="rounded border-slate-600 bg-[#0A0F1C] text-[#54D6C7] focus:ring-[#54D6C7]"
              />
              <span>Automatically run AI Detective match scan after submitting</span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#54D6C7] to-[#7298FF] hover:opacity-95 text-[#0A0F1C] font-bold text-sm shadow-glow flex items-center justify-center gap-2 disabled:opacity-60 transition-all btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Processing Case...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>{isLost ? 'Submit Lost Report & Analyze' : 'Submit Found Report & Analyze'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
