import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Sparkles,
  Eye,
  MapPin,
  Calendar,
  Lock,
  Image as ImageIcon,
  RefreshCw,
  Loader2,
  FolderOpen,
  X,
  Laptop,
  Briefcase,
  Wallet,
  KeyRound,
  Watch,
  Shirt,
  CupSoda,
  FileText,
  Package,
  RotateCcw,
  Clock,
} from 'lucide-react';
import { StatusBadge, DemoBadge } from './StatusBadge.jsx';
import { EmptyState } from './ui/EmptyState.jsx';
import { CardGridSkeleton } from './ui/Skeletons.jsx';
import { validateImageFile } from '../utils/constants.js';
import { optimizeImageForUpload } from '../utils/imageOptimizer.js';

const CATEGORY_ICONS = {
  Electronics: Laptop,
  'Bags & Luggage': Briefcase,
  'Wallets & IDs': Wallet,
  'Keys & Access': KeyRound,
  'Jewelry & Watches': Watch,
  'Clothing & Accessories': Shirt,
  'Drinkware & Gear': CupSoda,
  Documents: FileText,
  Other: Package,
};

export function ItemsRegistryView({
  items,
  sessionItemPhotos = {},
  loading,
  onInvestigate,
  investigatingId,
  onReanalyze,
  reanalyzingId,
  onNavigate,
}) {
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState(null);
  const [reanalyzeError, setReanalyzeError] = useState('');

  useEffect(() => {
    setReanalyzeError('');
    if (!selectedItem) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setSelectedItem(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedItem]);

  const hasActiveFilters =
    typeFilter !== 'all' || statusFilter !== 'all' || query.trim().length > 0;

  function resetFilters() {
    setTypeFilter('all');
    setStatusFilter('all');
    setQuery('');
  }

  const filtered = useMemo(
    () =>
      items.filter((item) => {
        if (typeFilter !== 'all' && item.type !== typeFilter) return false;
        if (statusFilter !== 'all' && item.status !== statusFilter) return false;
        if (query.trim()) {
          const q = query.trim().toLowerCase();
          const text = [
            item.title,
            item.category,
            item.description,
            item.location,
            item.aiVisualAnalysis?.summary,
            ...(item.aiVisualAnalysis?.primaryColors || []),
            ...(item.aiVisualAnalysis?.searchTags || []),
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!text.includes(q)) return false;
        }
        return true;
      }),
    [items, typeFilter, statusFilter, query]
  );

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Filter Toolbar */}
      <div className="surface-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            aria-label="Search items registry"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by item name, location, color, or visual tag..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#0A0F1C] border border-slate-700/80 text-sm text-[#F5F7FB] placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-[#54D6C7]/40 focus:border-[#54D6C7]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {['all', 'lost', 'found'].map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={typeFilter === t}
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize transition-colors btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7] ${
                typeFilter === t
                  ? 'bg-[#54D6C7] text-[#0A0F1C]'
                  : 'bg-[#192438] text-slate-300 border border-slate-700/70 hover:text-white'
              }`}
            >
              {t === 'all' ? 'All Reports' : `${t} Items`}
            </button>
          ))}

          <select
            aria-label="Filter by case status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-700/80 text-xs font-medium bg-[#0A0F1C] text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#54D6C7]/40"
          >
            <option value="all">All Statuses</option>
            <option value="open">Open Cases</option>
            <option value="claim_approved">Claim Approved</option>
            <option value="recovered">Recovered</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-700 text-xs font-medium text-slate-300 hover:bg-[#192438] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Items Grid */}
      {loading ? (
        <CardGridSkeleton count={3} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          imageSrc={!hasActiveFilters ? '/images/showcase/backpack-laptop.jpg' : null}
          imageAlt="Minimalist editorial preview of lost and found gear"
          title="No Matching Case Reports"
          description={
            hasActiveFilters
              ? 'No lost or found reports match your current filters.'
              : 'No reports are currently filed. Submit a lost or found report to trigger visual extraction and matching.'
          }
          actions={
            <>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-700 bg-[#192438] text-slate-200 text-xs font-semibold hover:bg-[#213049]"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Reset Filters
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('report-lost')}
                className="px-4 py-2 rounded-xl bg-[#54D6C7] text-[#0A0F1C] text-xs font-bold hover:bg-[#3fc4b4]"
              >
                Report Lost Item
              </button>
              <button
                type="button"
                onClick={() => onNavigate('report-found')}
                className="px-4 py-2 rounded-xl bg-[#7298FF] text-[#0A0F1C] text-xs font-bold hover:bg-[#5d87fa]"
              >
                Report Found Item
              </button>
            </>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((item) => {
            const isInvestigating = investigatingId === item.id;
            const isReanalyzing = reanalyzingId === item.id;
            const CategoryIcon = CATEGORY_ICONS[item.category] || Package;
            const colors = item.aiVisualAnalysis?.primaryColors || [];
            const tags = item.aiVisualAnalysis?.searchTags || [];
            const sessionPhoto = sessionItemPhotos[item.id];

            return (
              <div
                key={item.id}
                className="surface-card overflow-hidden hover:-translate-y-0.5 hover:border-[#54D6C7]/40 transition-all duration-200 flex flex-col"
              >
                {/* Visual Header: Real session photo if uploaded this session, else tasteful category illustration */}
                {sessionPhoto ? (
                  <div className="relative h-44 bg-[#0A0F1C] border-b border-slate-800">
                    <img
                      src={sessionPhoto}
                      alt={`Uploaded photograph of ${item.title}`}
                      width={360}
                      height={176}
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0B1020]/90 via-transparent to-[#0B1020]/40" />
                    <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                      <StatusBadge status={item.type} />
                      {item.isDemo && <DemoBadge />}
                    </div>
                    <div className="absolute top-3 right-3">
                      <StatusBadge status={item.status} />
                    </div>
                    <div className="absolute bottom-2.5 left-3 right-3 text-[10px] font-medium text-[#7AE4D8] flex items-center gap-1.5">
                      <ImageIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>Your uploaded photo (analyzed &amp; discarded server-side)</span>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 bg-gradient-to-br from-[#192438] to-[#121A2B] border-b border-slate-800 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1.5">
                        <StatusBadge status={item.type} />
                        {item.isDemo && <DemoBadge />}
                      </div>
                      <StatusBadge status={item.status} />
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#0B1020]/70 border border-slate-700/70 flex items-center justify-center text-[#54D6C7] shrink-0">
                          <CategoryIcon className="w-4 h-4" aria-hidden="true" />
                        </div>
                        <span className="text-[11px] text-slate-300 truncate">
                          {item.photoAnalyzed || item.aiVisualAnalysis?.analyzedWithImage
                            ? 'Photo traits extracted (image discarded)'
                            : 'Text profile analyzed'}
                        </span>
                      </div>
                      {colors.length > 0 && (
                        <span className="text-[11px] text-[#7AE4D8] truncate max-w-[110px] font-medium">
                          {colors.slice(0, 2).join(', ')}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Body */}
                <div className="p-4 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-2.5">
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#7298FF]">
                        {item.category}
                      </span>
                      <h3 className="text-base font-display font-semibold text-[#F5F7FB] leading-snug mt-0.5">
                        {item.title}
                      </h3>
                    </div>

                    <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">
                      {item.description}
                    </p>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        <span className="truncate max-w-[170px]">{item.location}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        <span className="font-mono">{item.eventDate}</span>
                      </span>
                    </div>

                    {/* Visual Item Analysis Summary & Tags */}
                    {item.aiVisualAnalysis?.summary && (
                      <div className="surface-subcard p-2.5 space-y-2">
                        <div className="flex items-center justify-between text-[11px] font-semibold">
                          <span className="inline-flex items-center gap-1 text-[#54D6C7]">
                            <Sparkles className="w-3 h-3" aria-hidden="true" /> FINDORA Visual
                            Profile
                          </span>
                          <span className="capitalize text-slate-400">
                            {item.aiVisualAnalysis.evidenceConfidence} conf.
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 line-clamp-2">
                          {item.aiVisualAnalysis.summary}
                        </p>
                        {tags.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {tags.slice(0, 4).map((tag, idx) => (
                              <span
                                key={idx}
                                className="px-1.5 py-0.5 rounded bg-[#0A0F1C] border border-slate-700/70 text-[10px] text-slate-300"
                              >
                                #{tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {item.hasPrivateContext && (
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300 bg-emerald-500/10 px-2.5 py-1 rounded-lg border border-emerald-500/30">
                        <Lock className="w-3 h-3" aria-hidden="true" />
                        Protected verification notes sealed
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="pt-3 border-t border-slate-800 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onInvestigate(item.id)}
                      disabled={isInvestigating || item.status === 'recovered'}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#54D6C7] hover:bg-[#3fc4b4] text-[#0A0F1C] text-xs font-bold disabled:opacity-50 transition-colors btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                      {isInvestigating ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Investigating...
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                          Run AI Detective
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedItem(item)}
                      className="p-2 rounded-xl border border-slate-700/80 bg-[#192438] text-slate-300 hover:text-white hover:border-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7]"
                      aria-label={`Inspect visual dossier for ${item.title}`}
                      title="Inspect Visual Dossier"
                    >
                      <Eye className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onReanalyze(item.id)}
                      disabled={isReanalyzing}
                      className="p-2 rounded-xl border border-slate-700/80 bg-[#192438] text-slate-300 hover:text-white hover:border-slate-600 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7]"
                      aria-label={`Refresh visual analysis for ${item.title}`}
                      title="Refresh Visual Item Analysis"
                    >
                      <RefreshCw
                        className={`w-4 h-4 ${isReanalyzing ? 'animate-spin text-[#54D6C7]' : ''}`}
                      />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Visual Dossier Modal */}
      {selectedItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dossier-modal-title"
          className="fixed inset-0 z-50 bg-[#040711]/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
        >
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-[#121A2B] border border-slate-700/80 rounded-2xl shadow-2xl animate-scale-in custom-scrollbar">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 sticky top-0 bg-[#121A2B] z-10">
              <div>
                <h3 id="dossier-modal-title" className="text-base font-display font-bold text-[#F5F7FB]">
                  Public Case &amp; Visual Dossier
                </h3>
                <p className="text-xs text-slate-400">
                  Private identifying details remain sealed server-side
                </p>
              </div>
              <button
                type="button"
                aria-label="Close dossier modal"
                onClick={() => setSelectedItem(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {sessionItemPhotos[selectedItem.id] && (
                <div className="relative rounded-xl overflow-hidden border border-slate-700">
                  <img
                    src={sessionItemPhotos[selectedItem.id]}
                    alt={`Uploaded photograph of ${selectedItem.title}`}
                    className="w-full h-52 object-cover"
                  />
                  <div className="px-3 py-1.5 bg-[#0A0F1C]/90 text-[11px] text-[#54D6C7]">
                    Temporary session preview — original photo discarded server-side
                  </div>
                </div>
              )}

              {(selectedItem.photoAnalyzed ||
                selectedItem.aiVisualAnalysis?.analyzedWithImage) && (
                <div className="rounded-xl bg-[#54D6C7]/10 border border-[#54D6C7]/30 px-3.5 py-2.5 text-xs text-[#CFF7F2] flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[#54D6C7] shrink-0" aria-hidden="true" />
                  <span>
                    Visual characteristics below were extracted from a temporary photograph; the
                    source image was discarded immediately after Visual Item Analysis.
                  </span>
                </div>
              )}

              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  <StatusBadge status={selectedItem.type} />
                  <StatusBadge status={selectedItem.status} />
                  {selectedItem.isDemo && <DemoBadge />}
                </div>
                <h4 className="text-lg font-display font-bold text-[#F5F7FB]">
                  {selectedItem.title}
                </h4>
                <p className="text-sm text-slate-300 mt-1 leading-relaxed">
                  {selectedItem.description}
                </p>
              </div>

              {/* Actual Recorded Timeline (only real timestamps) */}
              {(selectedItem.eventDate || selectedItem.createdAt || selectedItem.aiVisualAnalysis?.analyzedAt) && (
                <div className="surface-subcard p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                    <Clock className="w-3.5 h-3.5 text-[#7298FF]" aria-hidden="true" />
                    Recorded Timeline
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-400">
                    <div>
                      Incident Date:{' '}
                      <span className="font-mono text-slate-200">{selectedItem.eventDate}</span>
                    </div>
                    {selectedItem.createdAt && (
                      <div>
                        Filed:{' '}
                        <span className="font-mono text-slate-200">
                          {new Date(selectedItem.createdAt).toLocaleString()}
                        </span>
                      </div>
                    )}
                    {selectedItem.aiVisualAnalysis?.analyzedAt && (
                      <div>
                        Visual Profiled:{' '}
                        <span className="font-mono text-slate-200">
                          {new Date(selectedItem.aiVisualAnalysis.analyzedAt).toLocaleString()}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {selectedItem.aiVisualAnalysis ? (
                <div className="rounded-xl bg-[#0A0F1C] text-slate-100 p-4 border border-slate-800 space-y-3 text-xs">
                  <div className="flex items-center gap-2 text-[#54D6C7] font-semibold uppercase tracking-wider">
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    FINDORA Extracted Visual Characteristics
                  </div>
                  <p className="text-slate-200">{selectedItem.aiVisualAnalysis.summary}</p>
                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                    <div>
                      <span className="text-slate-400 block">Brand / Model</span>
                      <span className="font-medium text-white">
                        {selectedItem.aiVisualAnalysis.brandOrModel}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Material &amp; Texture</span>
                      <span className="font-medium text-white">
                        {selectedItem.aiVisualAnalysis.materialAndTexture}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Condition / Wear</span>
                      <span className="font-medium text-white">
                        {selectedItem.aiVisualAnalysis.conditionAndWear}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Primary Colors</span>
                      <span className="font-medium text-white">
                        {(selectedItem.aiVisualAnalysis.primaryColors || []).join(', ') || 'N/A'}
                      </span>
                    </div>
                  </div>
                  {(selectedItem.aiVisualAnalysis.distinctiveFeatures || []).length > 0 && (
                    <div className="pt-2 border-t border-slate-800">
                      <span className="text-slate-400 block mb-1">Distinctive Features</span>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedItem.aiVisualAnalysis.distinctiveFeatures.map((feat, idx) => (
                          <span
                            key={idx}
                            className="px-2 py-0.5 rounded bg-[#192438] border border-slate-700 text-[#7AE4D8]"
                          >
                            {feat}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="surface-subcard p-4 text-xs text-slate-400">
                  Visual Item Analysis has not been completed for this item yet.
                </div>
              )}

              {reanalyzeError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-200"
                >
                  {reanalyzeError}
                </div>
              )}

              <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">
                  Upload a temporary photo (JPEG, PNG, or WebP · max 4 MB) to refresh visual traits
                  (source photo is discarded immediately).
                </span>
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-700 bg-[#192438] hover:bg-[#213049] text-xs font-semibold text-slate-200">
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${reanalyzingId === selectedItem.id ? 'animate-spin text-[#54D6C7]' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Re-analyze with Photo</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      setReanalyzeError('');
                      if (!file) return;
                      const check = validateImageFile(file);
                      if (!check.ok) {
                        setReanalyzeError(check.error);
                        return;
                      }
                      const optimized = await optimizeImageForUpload(file);
                      const reader = new FileReader();
                      reader.onload = async (ev) => {
                        const preview = ev.target?.result || null;
                        const updated = await onReanalyze(selectedItem.id, optimized, preview);
                        if (updated) setSelectedItem(updated);
                      };
                      reader.readAsDataURL(optimized);
                    }}
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
