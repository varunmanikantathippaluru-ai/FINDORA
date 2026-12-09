import React, { useState, useEffect, useCallback } from 'react';
import { Menu, RefreshCw, Bell, CheckCircle2, AlertCircle, X, Lock, ChevronRight } from 'lucide-react';
import { api } from './api/client.js';
import { Sidebar } from './components/Sidebar.jsx';
import { DashboardView } from './components/DashboardView.jsx';
import { ReportItemView } from './components/ReportItemView.jsx';
import { ItemsRegistryView } from './components/ItemsRegistryView.jsx';
import { AiDetectiveView } from './components/AiDetectiveView.jsx';
import { RecoveryManagementView } from './components/RecoveryManagementView.jsx';
import { NotificationsView } from './components/NotificationsView.jsx';

const TAB_META = {
  dashboard: {
    crumb: 'Overview',
    title: 'Command Dashboard',
    subtitle: "Lost something? Let's find it. Live intake metrics, matching leads, and recovery progress",
  },
  'report-lost': {
    crumb: 'Report Lost',
    title: 'Report a Lost Item',
    subtitle: 'Log item details, analyze an optional temporary photo, and seal private ownership clues',
  },
  'report-found': {
    crumb: 'Report Found',
    title: 'Report a Found Item',
    subtitle: 'Capture visual item characteristics and protect private details for owner verification',
  },
  registry: {
    crumb: 'Items Registry',
    title: 'Items Registry',
    subtitle: 'Browse and filter open and recovered reports with extracted visual metadata',
  },
  detective: {
    crumb: 'AI Detective',
    title: 'AI Detective Workspace',
    subtitle: 'Four-signal visual, semantic, location, and temporal match investigation',
  },
  recovery: {
    crumb: 'Recovery Management',
    title: 'Recovery Management',
    subtitle: 'Private verification challenges, investigator audit, and final recovery sign-off',
  },
  notifications: {
    crumb: 'Notifications',
    title: 'Notifications',
    subtitle: 'Real-time updates on candidate matches, verification requests, and claim decisions',
  },
};

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [health, setHealth] = useState(null);
  const [stats, setStats] = useState(null);
  const [items, setItems] = useState([]);
  const [matches, setMatches] = useState([]);
  const [verifications, setVerifications] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  // Ephemeral session-only previews of photos the user actually uploaded in this browser session
  const [sessionItemPhotos, setSessionItemPhotos] = useState({});

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [investigatingId, setInvestigatingId] = useState(null);
  const [reanalyzingId, setReanalyzingId] = useState(null);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [investigatorPasscode, setInvestigatorPasscode] = useState('');
  const [toast, setToast] = useState(null);

  const showToast = useCallback((type, message) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5500);
    return () => clearTimeout(timer);
  }, [toast]);

  const loadAll = useCallback(
    async (isManualRefresh = false) => {
      try {
        if (isManualRefresh) setRefreshing(true);
        const healthRes = await api.getHealth();
        setHealth(healthRes);

        if (!healthRes?.services?.database?.configured) {
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const [statsRes, itemsRes, matchesRes, verificationsRes, notifRes] = await Promise.all([
          api.getDashboardStats(),
          api.getItems(),
          api.getMatches('all'),
          api.getVerifications(),
          api.getNotifications(),
        ]);

        setStats(statsRes);
        setItems(itemsRes.items || []);
        setMatches(matchesRes.matches || []);
        setVerifications(verificationsRes.verifications || []);
        setNotifications(notifRes.notifications || []);
        setUnreadCount(notifRes.unreadCount || 0);
      } catch (err) {
        showToast('error', err.message || 'Failed to sync workspace.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  async function handleInvestigateItem(itemId) {
    try {
      setInvestigatingId(itemId);
      const res = await api.investigateItem(itemId);
      await loadAll(false);
      setActiveTab('detective');
      showToast(
        'success',
        `AI Detective investigated ${res.investigatedCount} report(s) and surfaced ${res.matches?.length || 0} candidate match(es).`
      );
    } catch (err) {
      showToast('error', err.message || 'AI Detective investigation failed.');
    } finally {
      setInvestigatingId(null);
    }
  }

  async function handleReanalyzeItem(itemId, file = null, previewDataUrl = null) {
    try {
      setReanalyzingId(itemId);
      const res = await api.analyzeItem(itemId, file);
      if (previewDataUrl) {
        setSessionItemPhotos((prev) => ({ ...prev, [itemId]: previewDataUrl }));
      }
      await loadAll(false);
      showToast(
        'success',
        res?.preservedPhotoProfile
          ? res.message || 'Existing photo-derived visual profile preserved.'
          : 'Visual profile refreshed.'
      );
      return res?.item || null;
    } catch (err) {
      showToast('error', err.message || 'Failed to re-analyze item.');
      return null;
    } finally {
      setReanalyzingId(null);
    }
  }

  async function handleInitiateVerification(payload) {
    const res = await api.initiateVerification(payload);
    await loadAll(false);
    setActiveTab('recovery');
    showToast(
      'success',
      res?.reused
        ? 'An active verification challenge already exists for this match and was opened.'
        : 'Private ownership verification questions generated. Ready for claimant response.'
    );
  }

  async function handleDismissMatch(matchId, overridePasscode = investigatorPasscode) {
    try {
      await api.dismissMatch(matchId, overridePasscode);
      await loadAll(false);
      showToast('success', 'Candidate match dismissed.');
      return true;
    } catch (err) {
      if (err.code === 'INVALID_INVESTIGATOR_PASSCODE') {
        return 'PASSCODE_REQUIRED';
      }
      showToast('error', err.message || 'Failed to dismiss match.');
      return false;
    }
  }

  async function handleMarkRead(id) {
    try {
      await api.markNotificationRead(id);
      setNotifications((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
        setUnreadCount(next.filter((n) => !n.read).length);
        return next;
      });
    } catch (err) {
      showToast('error', err.message);
    }
  }

  async function handleMarkAllRead() {
    try {
      await api.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
      showToast('success', 'All alerts marked as read.');
    } catch (err) {
      showToast('error', err.message);
    }
  }

  async function handleSeedDemo() {
    try {
      setSeedingDemo(true);
      const res = await api.seedDemoData();
      await loadAll(false);
      showToast('success', res.message || 'Demo cases loaded.');
    } catch (err) {
      showToast('error', err.message || 'Failed to seed demo data.');
    } finally {
      setSeedingDemo(false);
    }
  }

  const pendingReviewsCount = verifications.filter(
    (v) => v.status === 'awaiting_claimant_answers' || v.status === 'awaiting_human_review'
  ).length;

  const meta = TAB_META[activeTab] || TAB_META.dashboard;
  const authProtected = health?.services?.investigatorAuth?.configured;

  return (
    <div className="min-h-screen flex bg-[#0B1020] text-[#F5F7FB]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        unreadNotifications={unreadCount}
        pendingReviews={pendingReviewsCount}
        health={health}
        investigatorActive={Boolean(investigatorPasscode)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-[#0B1020]/90 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-800 bg-[#121A2B] text-slate-300 hover:text-white hover:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7]"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                <span>FINDORA</span>
                <ChevronRight className="w-3 h-3 text-slate-600" aria-hidden="true" />
                <span className="text-[#54D6C7]">{meta.crumb}</span>
              </div>
              <h1 className="text-base sm:text-xl font-display font-bold text-[#F5F7FB] truncate">
                {meta.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {authProtected && (
              <div
                className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium ${
                  investigatorPasscode
                    ? 'bg-[#54D6C7]/10 border-[#54D6C7]/35 text-[#54D6C7]'
                    : 'bg-[#121A2B] border-slate-800 text-slate-400'
                }`}
              >
                <Lock className="w-3 h-3" aria-hidden="true" />
                <span>{investigatorPasscode ? 'Investigator Active' : 'Review Protected'}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => loadAll(true)}
              disabled={refreshing}
              aria-label="Refresh workspace data"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-800 bg-[#121A2B] text-xs font-semibold text-slate-200 hover:border-slate-700 hover:bg-[#192438] disabled:opacity-50 transition-colors btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-[#54D6C7]' : 'text-slate-400'}`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              className="relative p-2 rounded-xl border border-slate-800 bg-[#121A2B] text-slate-300 hover:border-slate-700 hover:bg-[#192438] hover:text-white transition-colors btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7]"
              aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 min-w-[18px] h-[18px] rounded-full bg-[#54D6C7] text-[#0A0F1C] text-[10px] font-mono font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Toast Notification */}
        {toast && (
          <div className="px-4 sm:px-8 pt-4" role="status" aria-live="polite">
            <div
              className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 text-xs font-medium shadow-card animate-slide-up ${
                toast.type === 'error'
                  ? 'bg-rose-500/15 border-rose-500/35 text-rose-200'
                  : 'bg-[#54D6C7]/15 border-[#54D6C7]/35 text-[#CFF7F2]'
              }`}
            >
              <div className="flex items-center gap-2">
                {toast.type === 'error' ? (
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-[#54D6C7] shrink-0" aria-hidden="true" />
                )}
                <span>{toast.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Dismiss notification"
                className="p-1 rounded hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              stats={stats}
              items={items}
              notifications={notifications}
              loading={loading}
              health={health}
              onNavigate={setActiveTab}
              onSeedDemo={handleSeedDemo}
              seedingDemo={seedingDemo}
            />
          )}

          {activeTab === 'report-lost' && (
            <ReportItemView
              key="lost"
              mode="lost"
              onNavigate={setActiveTab}
              onCreated={async (createdItem, _matchResult, uploadedPreviewUrl) => {
                if (createdItem?.id && uploadedPreviewUrl) {
                  setSessionItemPhotos((prev) => ({
                    ...prev,
                    [createdItem.id]: uploadedPreviewUrl,
                  }));
                }
                await loadAll(false);
              }}
            />
          )}

          {activeTab === 'report-found' && (
            <ReportItemView
              key="found"
              mode="found"
              onNavigate={setActiveTab}
              onCreated={async (createdItem, _matchResult, uploadedPreviewUrl) => {
                if (createdItem?.id && uploadedPreviewUrl) {
                  setSessionItemPhotos((prev) => ({
                    ...prev,
                    [createdItem.id]: uploadedPreviewUrl,
                  }));
                }
                await loadAll(false);
              }}
            />
          )}

          {activeTab === 'registry' && (
            <ItemsRegistryView
              items={items}
              sessionItemPhotos={sessionItemPhotos}
              loading={loading}
              onInvestigate={handleInvestigateItem}
              investigatingId={investigatingId}
              onReanalyze={handleReanalyzeItem}
              reanalyzingId={reanalyzingId}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'detective' && (
            <AiDetectiveView
              items={items}
              matches={matches}
              sessionItemPhotos={sessionItemPhotos}
              loading={loading}
              onInvestigateItem={handleInvestigateItem}
              investigatingId={investigatingId}
              onInitiateVerification={handleInitiateVerification}
              onDismissMatch={handleDismissMatch}
              passcode={investigatorPasscode}
              onPasscodeChange={setInvestigatorPasscode}
            />
          )}

          {activeTab === 'recovery' && (
            <RecoveryManagementView
              matches={matches}
              verifications={verifications}
              loading={loading}
              onInitiateVerification={handleInitiateVerification}
              onRefresh={() => loadAll(false)}
              onNavigate={setActiveTab}
              passcode={investigatorPasscode}
              onPasscodeChange={setInvestigatorPasscode}
              onError={(msg) => showToast('error', msg)}
            />
          )}

          {activeTab === 'notifications' && (
            <NotificationsView
              notifications={notifications}
              loading={loading}
              onMarkRead={handleMarkRead}
              onMarkAllRead={handleMarkAllRead}
              onNavigate={setActiveTab}
            />
          )}
        </main>
      </div>
    </div>
  );
}
