import React, { useEffect } from 'react';
import {
  LayoutDashboard,
  SearchX,
  PackageCheck,
  FolderSearch,
  Sparkles,
  ShieldCheck,
  Bell,
  Compass,
  X,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'report-lost', label: 'Report Lost', icon: SearchX },
  { id: 'report-found', label: 'Report Found', icon: PackageCheck },
  { id: 'registry', label: 'Items Registry', icon: FolderSearch },
  { id: 'detective', label: 'AI Detective', icon: Sparkles },
  { id: 'recovery', label: 'Recovery Management', icon: ShieldCheck },
  { id: 'notifications', label: 'Notifications', icon: Bell },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  unreadNotifications = 0,
  pendingReviews = 0,
  health,
  investigatorActive = false,
  collapsed = false,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) {
  const databaseOk = health?.services?.database?.configured;
  const aiOk = health?.services?.ai?.configured;
  const authProtected = health?.services?.investigatorAuth?.configured;

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onCloseMobile?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const renderSidebarBody = (isMobile = false) => {
    const isMini = collapsed && !isMobile;

    return (
      <div
        className={`flex flex-col h-full bg-[#0A0F1C] text-slate-200 border-r border-slate-800/80 select-none transition-all duration-200 ${
          isMini ? 'w-[76px]' : 'w-64'
        }`}
      >
        {/* Brand Header */}
        <div className="flex items-center justify-between px-4 py-5 border-b border-slate-800/80">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#54D6C7] to-[#7298FF] flex items-center justify-center shadow-glow shrink-0">
              <Compass className="w-5 h-5 text-[#0A0F1C]" strokeWidth={2.4} aria-hidden="true" />
            </div>
            {!isMini && (
              <div className="min-w-0">
                <div className="text-base font-display font-bold tracking-tight text-[#F5F7FB]">
                  FINDORA
                </div>
                <p className="text-[11px] text-[#54D6C7] leading-tight font-medium truncate">
                  Intelligent Lost &amp; Found
                </p>
              </div>
            )}
          </div>

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7]"
              aria-label="Close navigation"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                title={isMini ? 'Expand sidebar' : 'Collapse sidebar'}
                aria-label={isMini ? 'Expand sidebar' : 'Collapse sidebar'}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7]"
              >
                {isMini ? (
                  <PanelLeftOpen className="w-4 h-4" />
                ) : (
                  <PanelLeftClose className="w-4 h-4" />
                )}
              </button>
            )
          )}
        </div>

        {/* Navigation */}
        <nav
          aria-label="Main navigation"
          className="flex-1 px-2.5 py-4 space-y-1 overflow-y-auto custom-scrollbar"
        >
          {!isMini && (
            <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
              Platform
            </p>
          )}
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const badge =
              item.id === 'notifications' && unreadNotifications > 0
                ? unreadNotifications
                : item.id === 'recovery' && pendingReviews > 0
                  ? pendingReviews
                  : null;

            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                title={isMini ? item.label : undefined}
                aria-label={item.label}
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile?.();
                }}
                className={`relative w-full flex items-center ${
                  isMini ? 'justify-center px-2' : 'justify-between px-3'
                } py-2.5 rounded-xl text-sm font-medium transition-all duration-150 btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54D6C7] ${
                  isActive
                    ? 'bg-[#192438] text-[#F5F7FB] shadow-sm border border-[#54D6C7]/25'
                    : 'text-slate-400 hover:text-[#F5F7FB] hover:bg-[#121A2B]'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#54D6C7]"
                  />
                )}
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-colors ${
                      isActive ? 'text-[#54D6C7]' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  {!isMini && <span className="truncate">{item.label}</span>}
                </span>
                {!isMini && badge !== null && (
                  <span
                    className={`px-2 py-0.5 text-[11px] font-mono font-semibold rounded-full ${
                      isActive
                        ? 'bg-[#54D6C7]/20 text-[#54D6C7] border border-[#54D6C7]/40'
                        : 'bg-[#7298FF]/15 text-[#9CB7FF] border border-[#7298FF]/30'
                    }`}
                  >
                    {badge}
                  </span>
                )}
                {isMini && badge !== null && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#54D6C7]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* System Status Footer */}
        <div className="p-3.5 border-t border-slate-800/80 bg-[#070B16]/70 space-y-2.5">
          {!isMini ? (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                  System Status
                </span>
                {authProtected && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-300">
                    <Lock className="w-3 h-3 text-[#54D6C7]" aria-hidden="true" />
                    {investigatorActive ? 'Reviewer Ready' : 'Protected'}
                  </span>
                )}
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Database</span>
                  <span
                    className={`inline-flex items-center gap-1.5 font-medium ${
                      databaseOk ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-1.5 h-1.5 rounded-full ${
                        databaseOk ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                      }`}
                    />
                    {databaseOk ? 'Connected' : 'Unavailable'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Visual Intelligence</span>
                  <span
                    className={`inline-flex items-center gap-1.5 font-medium ${
                      aiOk ? 'text-[#54D6C7]' : 'text-amber-400'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-1.5 h-1.5 rounded-full ${
                        aiOk ? 'bg-[#54D6C7]' : 'bg-amber-400 animate-pulse'
                      }`}
                    />
                    {aiOk ? 'Configured' : 'Unavailable'}
                  </span>
                </div>
              </div>
              <p className="text-[10px] text-slate-400 pt-1.5 border-t border-slate-800/80">
                Lost something? Let&apos;s find it.
              </p>
            </>
          ) : (
            <div className="flex flex-col items-center gap-2 py-1" title="Platform status">
              <span
                className={`w-2 h-2 rounded-full ${
                  databaseOk ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <span
                className={`w-2 h-2 rounded-full ${aiOk ? 'bg-[#54D6C7]' : 'bg-amber-400'}`}
              />
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <aside className="hidden lg:block shrink-0">{renderSidebarBody(false)}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex animate-fade-in">
          <div
            className="fixed inset-0 bg-[#040711]/75 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{renderSidebarBody(true)}</div>
        </div>
      )}
    </>
  );
}
