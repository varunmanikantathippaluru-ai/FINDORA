import React, { Suspense, lazy, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Menu, RefreshCw, Bell, CheckCircle2, AlertCircle, X, Lock, ChevronRight } from 'lucide-react';
import { api } from './api/client.js';
import { Sidebar } from './components/Sidebar.jsx';
import { DashboardView } from './components/DashboardView.jsx';
import { ListSkeleton } from './components/ui/Skeletons.jsx';

const ReportItemView = lazy(() =>
  import('./components/ReportItemView.jsx').then((m) => ({ default: m.ReportItemView }))
);
const ItemsRegistryView = lazy(() =>
  import('./components/ItemsRegistryView.jsx').then((m) => ({ default: m.ItemsRegistryView }))
);
const AiDetectiveView = lazy(() =>
  import('./components/AiDetectiveView.jsx').then((m) => ({ default: m.AiDetectiveView }))
);
const RecoveryManagementView = lazy(() =>
  import('./components/RecoveryManagementView.jsx').then((m) => ({
    default: m.RecoveryManagementView,
  }))
);
const NotificationsView = lazy(() =>
  import('./components/NotificationsView.jsx').then((m) => ({ default: m.NotificationsView }))
);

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
  const inFlightSyncRef = useRef(null);

  const showToast = useCallback((type, message) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5500);
    return () => clearTimeout(timer);
  }, [toast]);

  const syncScopes = useCallback(
    async (
      scopes = ['health', 'stats', 'items', 'matches', 'verifications', 'notifications'],
      isManualRefresh = false
    ) => {
      try {
        if (isManualRefresh) setRefreshing(true);

        const scopeSet = new Set(scopes);
        const tasks = [];
        const keys = [];

        if (scopeSet.has('health')) {
          keys.push('health');
          tasks.push(api.getHealth());
        }
        if (scopeSet.has('stats')) {
          keys.push('stats');
          tasks.push(api.getDashboardStats());
        }
        if (scopeSet.has('items')) {
          keys.push('items');
          tasks.push(api.getItems());
        }
        if (scopeSet.has('matches')) {
          keys.push('matches');
          tasks.push(api.getMatches('all'));
        }
        if (scopeSet.has('verifications')) {
          keys.push('verifications');
          tasks.push(api.getVerifications());
        }
        if (scopeSet.has('notifications')) {
          keys.push('notifications');
          tasks.push(api.getNotifications());
        }

        const settled = await Promise.allSettled(tasks);
        const resultByKey = {};
        let firstNonDbError = null;

        settled.forEach((res, idx) => {
          const key = keys[idx];
          if (res.status === 'fulfilled') {
            resultByKey[key] = res.value;
          } else if (res.reason?.code !== 'FIREBASE_NOT_CONFIGURED' && !firstNonDbError) {
            firstNonDbError = res.reason;
          }
        });

        if (resultByKey.health) setHealth(resultByKey.health);
        if (resultByKey.stats) setStats(resultByKey.stats);
        if (resultByKey.items) setItems(resultByKey.items.items || []);
        if (resultByKey.matches) setMatches(resultByKey.matches.matches || []);
        if (resultByKey.verifications) {
          setVerifications(resultByKey.verifications.verifications || []);
        }
        if (resultByKey.notifications) {
          setNotifications(resultByKey.notifications.notifications || []);
          setUnreadCount(resultByKey.notifications.unreadCount || 0);
        }

        const dbConfigured = resultByKey.health
          ? resultByKey.health?.services?.database?.configured !== false
          : true;

        if (firstNonDbError && dbConfigured) {
          showToast('error', firstNonDbError.message || 'Failed to sync workspace.');
        }
      } catch (err) {
        showToast('error', err.message || 'Failed to sync workspace.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showToast]
  );

  const loadAll = useCallback(
    async (isManualRefresh = false) => {
      if (inFlightSyncRef.current && !isManualRefresh) {
        return inFlightSyncRef.current;
      }
      const promise = syncScopes(
        ['health', 'stats', 'items', 'matches', 'verifications', 'notifications'],
        isManualRefresh
      ).finally(() => {
        if (inFlightSyncRef.current === promise) {
          inFlightSyncRef.current = null;
        }
      });
      inFlightSyncRef.current = promise;
      return promise;
    },
    [syncScopes]
  );

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  const handleInvestigateItem = useCallback(
    async (itemId) => {
      try {
        setInvestigatingId(itemId);
        const res = await api.investigateItem(itemId);
        await syncScopes(['stats', 'matches', 'notifications']);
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
    },
    [showToast, syncScopes]
  );

  const handleReanalyzeItem = useCallback(
    async (itemId, file = null, previewDataUrl = null) => {
      try {
        setReanalyzingId(itemId);
        const res = await api.analyzeItem(itemId, file);
        if (previewDataUrl) {
          setSessionItemPhotos((prev) => ({ ...prev, [itemId]: previewDataUrl }));
        }
        if (res?.item) {
          setItems((prev) => prev.map((it) => (it.id === itemId ? res.item : it)));
        } else {
          await syncScopes(['items']);
        }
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
    },
    [showToast, syncScopes]
  );

  const handleInitiateVerification = useCallback(
    async (payload) => {
      const res = await api.initiateVerification(payload);
      await syncScopes(['stats', 'matches', 'verifications', 'notifications']);
      setActiveTab('recovery');
      showToast(
        'success',
        res?.reused
          ? 'An active verification challenge already exists for this match and was opened.'
          : 'Private ownership verification questions generated. Ready for claimant response.'
      );
    },
    [showToast, syncScopes]
  );

  const handleDismissMatch = useCallback(
    async (matchId, overridePasscode = investigatorPasscode) => {
      try {
        await api.dismissMatch(matchId, overridePasscode);
        setMatches((prev) =>
          prev.map((m) => (m.id === matchId ? { ...m, status: 'dismissed' } : m))
        );
        await syncScopes(['stats']);
        showToast('success', 'Candidate match dismissed.');
        return true;
      } catch (err) {
        if (err.code === 'INVALID_INVESTIGATOR_PASSCODE') {
          return 'PASSCODE_REQUIRED';
        }
        showToast('error', err.message || 'Failed to dismiss match.');
        return false;
      }
    },
    [investigatorPasscode, showToast, syncScopes]
  );

  const handleMarkRead = useCallback(
    async (id) => {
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
    },
    [showToast]
  );

  const handleMarkAllRead = useCallback(async () => {
    try {
      await api.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
      showToast('success', 'All alerts marked as read.');
    } catch (err) {
      showToast('error', err.message);
    }
  }, [showToast]);

  const handleSeedDemo = useCallback(async () => {
    try {
      setSeedingDemo(true);
      const res = await api.seedDemoData();
      await syncScopes(['stats', 'items', 'notifications']);
      showToast('success', res.message || 'Demo cases loaded.');
    } catch (err) {
      showToast('error', err.message || 'Failed to seed demo data.');
    } finally {
      setSeedingDemo(false);
    }
  }, [showToast, syncScopes]);

  const handleReportCreated = useCallback(
    async (createdItem, matchResult, uploadedPreviewUrl) => {
      if (createdItem?.id && uploadedPreviewUrl) {
        setSessionItemPhotos((prev) => ({
          ...prev,
          [createdItem.id]: uploadedPreviewUrl,
        }));
      }
      const scopes = ['stats', 'items', 'notifications'];
      if (matchResult?.matches?.length > 0) scopes.push('matches');
      await syncScopes(scopes);
    },
    [syncScopes]
  );

  const handleToggleCollapse = useCallback(() => {
    setSidebarCollapsed((c) => !c);
  }, []);

  const handleCloseMobile = useCallback(() => {
    setMobileMenuOpen(false);
  }, []);

  const handleRefreshRecovery = useCallback(
    () => syncScopes(['stats', 'items', 'matches', 'verifications', 'notifications']),
    [syncScopes]
  );

  const handleReportError = useCallback((msg) => showToast('error', msg), [showToast]);

  const pendingReviewsCount = useMemo(() => {
    if (verifications.length > 0) {
      return verifications.filter(
        (v) => v.status === 'awaiting_claimant_answers' || v.status === 'awaiting_human_review'
      ).length;
    }
    return (
      (stats?.counts?.pipeline?.verificationPending || 0) +
      (stats?.counts?.pipeline?.awaitingHumanReview || 0)
    );
  }, [verifications, stats]);

  const meta = TAB_META[activeTab] || TAB_META.dashboard;
  const authProtected = health?.services?.investigatorAuth?.configured;

  return (
    <div className="min-h-screen flex bg-[#0B1020] text-[#F5F7FB]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:px-4 focus:py-2 focus:rounded-xl focus:bg-[#54D6C7] focus:text-[#0A0F1C] focus:text-xs focus:font-bold focus:shadow-lg"
      >
        Skip to main content
      </a>

      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        unreadNotifications={unreadCount}
        pendingReviews={pendingReviewsCount}
        health={health}
        investigatorActive={Boolean(investigatorPasscode)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={handleToggleCollapse}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={handleCloseMobile}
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
                <ChevronRight className="w-3 h-3 text-slate-500" aria-hidden="true" />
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
                    : 'bg-[#121A2B] border-slate-800 text-slate-300'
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
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto focus:outline-none"
        >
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

          <Suspense fallback={<ListSkeleton count={3} />}>
            {activeTab === 'report-lost' && (
              <ReportItemView
                key="lost"
                mode="lost"
                onNavigate={setActiveTab}
                onCreated={handleReportCreated}
              />
            )}

            {activeTab === 'report-found' && (
              <ReportItemView
                key="found"
                mode="found"
                onNavigate={setActiveTab}
                onCreated={handleReportCreated}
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
                onRefresh={handleRefreshRecovery}
                onNavigate={setActiveTab}
                passcode={investigatorPasscode}
                onPasscodeChange={setInvestigatorPasscode}
                onError={handleReportError}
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
          </Suspense>
        </main>
      </div>
    </div>
  );
}
