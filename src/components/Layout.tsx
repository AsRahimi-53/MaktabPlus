import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookCopy,
  BookOpen,
  Building2,
  Calendar,
  CalendarClock,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  Eye,
  GraduationCap,
  Info,
  Layers,
  LayoutDashboard,
  Lock,
  Menu,
  Package,
  ScrollText,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { useDatabase } from '../context/DatabaseContext';
import type { ModuleKey } from '../i18n/translations';
import { canAccessModule, isModuleReadOnly } from '../logic/permissions';
import {
  getDefaultSubTab,
  getSubMenuLabel,
  getVisibleModuleSubMenus,
} from '../logic/navigation';
import { searchWorkspaceEntities, type QuickSearchHit } from '../logic/globalSearch';
import { BrandLogo } from './common/BrandLogo';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { PWAInstallButton } from './PWAInstallButton';
import { formatHeaderDate } from '../utils/date';
import { formatClassSectionLabel } from '../logic/classLabels';
import type { AppModuleKey, Language } from '../types/schema';

interface LayoutProps {
  activeModule: ModuleKey;
  onSelectModule: (mod: ModuleKey) => void;
  canGoBack: boolean;
  onBack: () => void;
  children: React.ReactNode;
}

const NAV_GROUPS: {
  groupKey: 'overview' | 'academic' | 'operations' | 'administration';
  items: { key: ModuleKey; icon: React.ComponentType<{ className?: string }> }[];
}[] = [
  {
    groupKey: 'overview',
    items: [
      { key: 'dashboard', icon: LayoutDashboard },
      { key: 'reports', icon: BarChart3 },
      { key: 'school', icon: Building2 },
    ],
  },
  {
    groupKey: 'academic',
    items: [
      { key: 'personnel', icon: Users },
      { key: 'students', icon: GraduationCap },
      { key: 'idcards', icon: CreditCard },
      { key: 'classes', icon: Layers },
      { key: 'timetable', icon: CalendarClock },
      { key: 'attendance', icon: ClipboardCheck },
      { key: 'exams', icon: CheckSquare },
      { key: 'lessons', icon: Sparkles },
    ],
  },
  {
    groupKey: 'operations',
    items: [
      { key: 'finance', icon: Wallet },
      { key: 'inventory', icon: Package },
      { key: 'library', icon: BookOpen },
      { key: 'textbooks', icon: BookCopy },
      { key: 'plans', icon: CheckSquare },
    ],
  },
  {
    groupKey: 'administration',
    items: [
      { key: 'correspondence', icon: ScrollText },
      { key: 'security', icon: ShieldCheck },
      { key: 'backup', icon: Archive },
      { key: 'about', icon: Info },
    ],
  },
];

export const Layout: React.FC<LayoutProps> = ({
  activeModule,
  onSelectModule,
  canGoBack,
  onBack,
  children,
}) => {
  const { lang, dir, setLang, t, tri } = useI18n();
  const {
    db,
    activeYearId,
    setActiveYearId,
    activeSubTabs,
    navigateTo,
    mobileMenuOpen,
    setMobileMenuOpen,
    openEntityFromSearch,
    currentUser,
    userAccess,
    permissionNotice,
    clearPermissionNotice,
    lockSession,
    isLicenseExpired,
    licenseExpiresAt,
    setRenewalMode,
    superAdminUser,
    setSuperAdminPortalOpen,
    isDemoMode,
    exitDemoMode,
  } = useDatabase();
  const isOnline = useOnlineStatus();
  const activeModuleReadOnly =
    !isDemoMode &&
    activeModule !== 'about' &&
    !isLicenseExpired &&
    isModuleReadOnly(userAccess, activeModule);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [sidebarQuery, setSidebarQuery] = useState('');
  const [expandedModules, setExpandedModules] = useState<Partial<Record<AppModuleKey, boolean>>>({
    [activeModule]: true,
  });

  // Global Quick Search Bar state
  const [quickQuery, setQuickQuery] = useState('');
  const [quickOpen, setQuickOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [activeHitIndex, setActiveHitIndex] = useState(0);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const currentSubTab = activeSubTabs[activeModule] || '';

  const scrollToTop = () => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    }
    if (typeof document !== 'undefined') {
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }
    mainRef.current?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  };

  useEffect(() => {
    setExpandedModules((prev) => (prev[activeModule] ? prev : { ...prev, [activeModule]: true }));
  }, [activeModule]);

  useEffect(() => {
    scrollToTop();
  }, [activeModule, currentSubTab]);

  const schoolName = db?.schools[0]?.Name || t.appName;
  const formattedToday = useMemo(() => formatHeaderDate(new Date(), lang), [lang]);

  const quickResults = useMemo(
    () => searchWorkspaceEntities(db, quickQuery, userAccess, activeYearId, 6),
    [db, quickQuery, userAccess, activeYearId],
  );

  const flatQuickHits = useMemo<QuickSearchHit[]>(
    () => [...quickResults.students, ...quickResults.personnel, ...quickResults.classes],
    [quickResults],
  );

  useEffect(() => {
    setActiveHitIndex(0);
  }, [quickQuery]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setMobileSearchOpen(true);
        setQuickOpen(true);
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
        });
      }
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setQuickOpen(false);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleSelectSearchHit = (hit: QuickSearchHit) => {
    openEntityFromSearch(hit.kind, hit.id);
    setQuickQuery('');
    setQuickOpen(false);
    setMobileSearchOpen(false);
    setMobileMenuOpen(false);
  };

  const filteredGroups = useMemo(() => {
    const q = sidebarQuery.trim().toLowerCase();
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items
        .filter((item) => canAccessModule(userAccess, item.key))
        .map((item) => {
          const allSubs = getVisibleModuleSubMenus(item.key, userAccess);
          const moduleMatches = !q || t.modules[item.key].toLowerCase().includes(q);
          const matchingSubs = q
            ? allSubs.filter((sub) => getSubMenuLabel(sub, lang).toLowerCase().includes(q))
            : allSubs;
          return {
            ...item,
            visible: moduleMatches || matchingSubs.length > 0,
            subItems: moduleMatches ? allSubs : matchingSubs,
            hasQueryMatch: Boolean(q && matchingSubs.length > 0),
          };
        })
        .filter((item) => item.visible),
    })).filter((group) => group.items.length > 0);
  }, [sidebarQuery, t, userAccess, lang]);

  const handleToggleMenu = () => {
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      setDesktopSidebarOpen((prev) => !prev);
    } else {
      setMobileMenuOpen(!mobileMenuOpen);
    }
  };

  const BackIcon = dir === 'rtl' ? ArrowRight : ArrowLeft;
  const CollapsedChevron = dir === 'rtl' ? ChevronLeft : ChevronRight;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-gradient-to-b from-[#0A2B4C] via-[#0B3258] to-[#08223D] text-slate-100 border-e border-[#14436E]">
      <div className="flex items-center justify-between gap-2.5 border-b border-white/12 bg-white/[0.03] px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="shrink-0 rounded-xl bg-white border border-white/20 p-1 shadow-xs">
            <BrandLogo size={42} variant="full" title={t.appName} />
          </div>
          <div className="min-w-0">
            <div className="text-lg font-bold tracking-tight text-white truncate">
              {t.appName}
            </div>
            <div className="text-[0.8125rem] text-sky-200/80 truncate">{schoolName}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label={t.close}
          className="lg:hidden rounded-lg p-1.5 text-sky-200 hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Sidebar Search / Filter */}
      <div className="px-3 pt-3 pb-1">
        <div className="relative">
          <Search className="w-4 h-4 text-sky-200/70 absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
          <input
            type="search"
            value={sidebarQuery}
            onChange={(e) => setSidebarQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            className="w-full rounded-lg border border-white/15 bg-white/10 ps-9 pe-3 py-2 text-sm text-white placeholder:text-sky-200/60 focus:border-[#DFB13E] focus:bg-white/15 focus:outline-none focus:ring-2 focus:ring-[#DFB13E]/25"
          />
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-5" aria-label="Main navigation">
        {filteredGroups.length === 0 ? (
          <p className="px-3 py-4 text-sm text-sky-200/60">{t.noRecords}</p>
        ) : (
          filteredGroups.map((group) => (
            <div key={group.groupKey}>
              <div className="px-3 mb-2 text-[0.8125rem] font-bold text-amber-300/85">
                {t.navGroups[group.groupKey]}
              </div>
              <div className="space-y-0.5">
                {group.items.map(({ key, icon: Icon, subItems, hasQueryMatch }) => {
                  const isActive = activeModule === key;
                  const modReadOnly = isModuleReadOnly(userAccess, key);
                  const hasSubMenus = subItems.length > 0;
                  const isExpanded = hasSubMenus && (hasQueryMatch || Boolean(expandedModules[key]));
                  const activeSubTabId =
                    activeSubTabs[key] || getDefaultSubTab(key, userAccess) || subItems[0]?.id;

                  return (
                    <div key={key} className="space-y-0.5">
                      <button
                        type="button"
                        data-testid={`nav-${key}`}
                        aria-expanded={hasSubMenus ? isExpanded : undefined}
                        onClick={() => {
                          if (!hasSubMenus) {
                            onSelectModule(key);
                            setMobileMenuOpen(false);
                            scrollToTop();
                            return;
                          }
                          if (mobileMenuOpen) {
                            setExpandedModules((prev) => ({
                              ...prev,
                              [key]: !isExpanded,
                            }));
                            return;
                          }
                          if (isExpanded) {
                            if (isActive) {
                              setExpandedModules((prev) => ({ ...prev, [key]: false }));
                            } else {
                              onSelectModule(key);
                              scrollToTop();
                            }
                          } else {
                            setExpandedModules((prev) => ({ ...prev, [key]: true }));
                            onSelectModule(key);
                            scrollToTop();
                          }
                        }}
                        className={`w-full flex items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          isActive
                            ? 'bg-white text-[#0A2B4C] border border-white font-bold shadow-xs'
                            : 'text-slate-100 border border-transparent hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'text-[#0B3B66]' : 'text-sky-200/85'}`} />
                          <span className="truncate">{t.modules[key]}</span>
                        </span>
                        <span className="flex items-center gap-1 shrink-0">
                          {modReadOnly && !isDemoMode && (
                            <Eye
                              className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-amber-700' : 'text-amber-300'}`}
                              aria-label={tri('یوازې لیدونکی', 'فقط بیننده', 'View Only')}
                            />
                          )}
                          {hasSubMenus &&
                            (isExpanded ? (
                              <ChevronDown className={`w-4 h-4 ${isActive ? 'text-[#0A2B4C]/80' : 'text-sky-200/75'}`} />
                            ) : (
                              <CollapsedChevron className={`w-4 h-4 ${isActive ? 'text-[#0A2B4C]/70' : 'text-sky-200/65'}`} />
                            ))}
                        </span>
                      </button>

                      {hasSubMenus && isExpanded && (
                        <div
                          data-testid={`subnav-list-${key}`}
                          className="ms-4 ps-2.5 border-s border-amber-300/35 space-y-0.5 py-0.5"
                        >
                          {subItems.map((sub) => {
                            const subActive = isActive && activeSubTabId === sub.id;
                            return (
                              <button
                                key={sub.id}
                                type="button"
                                data-testid={`subnav-${key}-${sub.id}`}
                                onClick={() => {
                                  navigateTo(key, sub.id);
                                  setMobileMenuOpen(false);
                                  scrollToTop();
                                }}
                                className={`w-full flex items-center justify-start gap-2 rounded-md px-3 py-2 text-[0.875rem] transition-colors text-start cursor-pointer ${
                                  subActive
                                    ? 'bg-[#DFB13E]/20 text-amber-200 font-semibold'
                                    : 'text-sky-100/85 hover:bg-white/10 hover:text-white'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    subActive ? 'bg-[#DFB13E]' : 'bg-sky-300/45'
                                  }`}
                                />
                                <span className="truncate">{getSubMenuLabel(sub, lang)}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </nav>

      <div className="border-t border-white/12 bg-[#071D34]/90 px-4 py-3 space-y-2">
        {superAdminUser && !isDemoMode && (
          <button
            type="button"
            onClick={() => setSuperAdminPortalOpen(true)}
            className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-amber-300/35 bg-amber-400/15 px-3 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-400/25 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 text-[#DFB13E]" />
            <span>{tri('د سوپر اډمین پورټل', 'پورتال سوپر ادمین', 'Super Admin Portal')}</span>
          </button>
        )}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white truncate">
              {currentUser?.Username || 'admin'}
            </div>
            <div className="text-xs text-sky-200/80 truncate flex items-center gap-1.5">
              {isDemoMode ? (
                tri('Demo (یوازې کتنه)', 'Demo (فقط مشاهده)', 'Demo (Read-Only)')
              ) : isOnline ? (
                t.onlineBadge
              ) : (
                <span
                  role="status"
                  title={t.offlineBadge}
                  aria-label={t.offlineBadge}
                  className="inline-flex items-center text-amber-300"
                >
                  <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            data-testid="lock-session-btn"
            onClick={lockSession}
            title={t.lockScreen}
            aria-label={t.lockScreen}
            className="rounded-lg border border-white/15 bg-white/10 p-2 text-white hover:bg-white/20 transition-colors cursor-pointer"
          >
            <Lock className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F3F7F6] text-slate-900">
      {/* Desktop Sidebar (toggled by always-visible hamburger button) */}
      {desktopSidebarOpen && (
        <aside className="hidden lg:block w-[296px] shrink-0 sticky top-0 h-screen">
          {sidebarContent}
        </aside>
      )}

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-[296px] h-full shadow-xl">{sidebarContent}</div>
          <button
            type="button"
            aria-label={t.close}
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-slate-900/30 cursor-pointer"
          />
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-xs">
          <div className="flex flex-wrap md:flex-nowrap items-center justify-between gap-2 lg:gap-3 px-4 lg:px-6 min-h-14 py-1.5 md:py-0">
            {/* Zone 1: Always-Visible Hamburger + Back Button + Screen Title */}
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={handleToggleMenu}
                aria-label={t.menu}
                title={t.menu}
                data-testid="hamburger-menu-btn"
                className="rounded-lg border border-slate-200 bg-teal-50/50 p-2 text-teal-800 hover:bg-teal-100/70 transition-colors shrink-0 cursor-pointer"
              >
                <Menu className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onBack}
                disabled={!canGoBack}
                aria-label={t.back}
                title={t.back}
                data-testid="back-nav-btn"
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  canGoBack
                    ? 'border-slate-200 bg-white text-slate-700 hover:bg-teal-50 hover:text-teal-900 hover:border-teal-200 cursor-pointer'
                    : 'border-slate-200/70 bg-slate-50 text-slate-400 cursor-not-allowed'
                }`}
              >
                <BackIcon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.back}</span>
              </button>

              <div
                className={`items-center gap-2 shrink-0 ${
                  desktopSidebarOpen ? 'flex lg:hidden' : 'flex'
                }`}
              >
                <div className="rounded-lg bg-white border border-slate-200/80 p-0.5">
                  <BrandLogo size={24} variant="mark" title={t.appName} />
                </div>
              </div>

              <h1 className="text-base lg:text-lg font-semibold text-slate-900 truncate ms-0.5">
                {t.modules[activeModule]}
              </h1>
            </div>

            {/* Global Quick Search Bar (Students, Personnel, Classes by Name or ID) */}
            <div
              ref={searchContainerRef}
              className={`relative ${
                mobileSearchOpen ? 'order-last w-full pt-1 pb-1.5 md:order-none md:w-auto md:pt-0 md:pb-0' : 'hidden'
              } md:block md:flex-1 md:max-w-[230px] lg:max-w-[290px] xl:max-w-[340px]`}
            >
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  data-testid="global-quick-search-input"
                  value={quickQuery}
                  onFocus={() => setQuickOpen(true)}
                  onChange={(e) => {
                    setQuickQuery(e.target.value);
                    setQuickOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setQuickOpen(false);
                      setQuickQuery('');
                      setMobileSearchOpen(false);
                      searchInputRef.current?.blur();
                      return;
                    }
                    if (e.key === 'ArrowDown' && flatQuickHits.length > 0) {
                      e.preventDefault();
                      setActiveHitIndex((prev) => (prev + 1) % flatQuickHits.length);
                      return;
                    }
                    if (e.key === 'ArrowUp' && flatQuickHits.length > 0) {
                      e.preventDefault();
                      setActiveHitIndex(
                        (prev) => (prev - 1 + flatQuickHits.length) % flatQuickHits.length,
                      );
                      return;
                    }
                    if (e.key === 'Enter' && quickOpen && flatQuickHits.length > 0) {
                      e.preventDefault();
                      const chosen = flatQuickHits[activeHitIndex] || flatQuickHits[0];
                      if (chosen) handleSelectSearchHit(chosen);
                    }
                  }}
                  placeholder={tri(
                    'چټکه پلټنه (زده‌کوونکی، کارکوونکی)...',
                    'جستجوی سریع (شاگرد، کارمند)...',
                    'Quick search (student, staff)...',
                  )}
                  aria-label={tri(
                    'په سیستم کې چټکه پلټنه',
                    'جستجوی سریع در سیستم',
                    'Global quick search',
                  )}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/90 ps-9 pe-20 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/15"
                />
                {quickQuery ? (
                  <button
                    type="button"
                    aria-label={t.close}
                    onClick={() => {
                      setQuickQuery('');
                      setQuickOpen(false);
                      searchInputRef.current?.focus();
                    }}
                    className="absolute top-1/2 -translate-y-1/2 end-2 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <kbd className="hidden lg:inline-flex items-center rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-mono-num text-slate-400 absolute top-1/2 -translate-y-1/2 end-2 pointer-events-none">
                    Ctrl+K
                  </kbd>
                )}
              </div>

              {quickOpen && quickQuery.trim().length > 0 && (
                <div
                  role="listbox"
                  data-testid="global-quick-search-results"
                  className="absolute start-0 end-0 top-full mt-1.5 max-h-[70vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl z-50 divide-y divide-slate-100"
                >
                  {quickResults.totalCount === 0 ? (
                    <div className="px-4 py-5 text-center text-xs text-slate-500">
                      {tri(
                        'کوم زده‌کوونکی، کارکوونکی یا ټولګی ونه موندل شو.',
                        'هیچ شاگرد، کارمند یا صنفی یافت نشد.',
                        'No matching students, personnel, or classes found.',
                      )}
                    </div>
                  ) : (
                    <>
                      {quickResults.students.length > 0 && (
                        <div className="py-1.5">
                          <div className="px-3 py-1 text-[10px] font-bold text-slate-400 flex items-center gap-1.5">
                            <GraduationCap className="w-3 h-3 text-teal-700" />
                            <span>{tri('زده‌کوونکي', 'شاگردان', 'Students')}</span>
                          </div>
                          {quickResults.students.map((hit) => {
                            const idx = flatQuickHits.findIndex(
                              (h) => h.kind === hit.kind && h.id === hit.id,
                            );
                            const active = idx === activeHitIndex;
                            return (
                              <button
                                key={`st-${hit.id}`}
                                type="button"
                                role="option"
                                aria-selected={active}
                                data-testid={`quick-search-hit-student-${hit.id}`}
                                onClick={() => handleSelectSearchHit(hit)}
                                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-start text-xs transition-colors cursor-pointer ${
                                  active ? 'bg-teal-50 text-teal-950' : 'hover:bg-slate-50 text-slate-800'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold truncate">{hit.title}</div>
                                  <div className="text-[11px] text-slate-500 truncate">{hit.subtitle}</div>
                                </div>
                                <span className="shrink-0 rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-mono-num font-semibold text-teal-800 tabular-nums">
                                  {hit.code}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {quickResults.personnel.length > 0 && (
                        <div className="py-1.5">
                          <div className="px-3 py-1 text-[10px] font-bold text-slate-400 flex items-center gap-1.5">
                            <UserCheck className="w-3 h-3 text-teal-700" />
                            <span>{tri('کارکوونکي او استادان', 'کارمندان و اساتید', 'Personnel')}</span>
                          </div>
                          {quickResults.personnel.map((hit) => {
                            const idx = flatQuickHits.findIndex(
                              (h) => h.kind === hit.kind && h.id === hit.id,
                            );
                            const active = idx === activeHitIndex;
                            return (
                              <button
                                key={`per-${hit.id}`}
                                type="button"
                                role="option"
                                aria-selected={active}
                                data-testid={`quick-search-hit-personnel-${hit.id}`}
                                onClick={() => handleSelectSearchHit(hit)}
                                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-start text-xs transition-colors cursor-pointer ${
                                  active ? 'bg-teal-50 text-teal-950' : 'hover:bg-slate-50 text-slate-800'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold truncate">{hit.title}</div>
                                  <div className="text-[11px] text-slate-500 truncate">{hit.subtitle}</div>
                                </div>
                                <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono-num font-semibold text-slate-700 tabular-nums">
                                  {hit.code}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {quickResults.classes.length > 0 && (
                        <div className="py-1.5">
                          <div className="px-3 py-1 text-[10px] font-bold text-slate-400 flex items-center gap-1.5">
                            <Layers className="w-3 h-3 text-teal-700" />
                            <span>{tri('ټولګي او شعبې', 'صنف‌ها و شعبات', 'Classes')}</span>
                          </div>
                          {quickResults.classes.map((hit) => {
                            const idx = flatQuickHits.findIndex(
                              (h) => h.kind === hit.kind && h.id === hit.id,
                            );
                            const active = idx === activeHitIndex;
                            return (
                              <button
                                key={`cs-${hit.id}`}
                                type="button"
                                role="option"
                                aria-selected={active}
                                data-testid={`quick-search-hit-classSection-${hit.id}`}
                                onClick={() => handleSelectSearchHit(hit)}
                                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-start text-xs transition-colors cursor-pointer ${
                                  active ? 'bg-teal-50 text-teal-950' : 'hover:bg-slate-50 text-slate-800'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold truncate">{hit.title}</div>
                                  <div className="text-[11px] text-slate-500 truncate">{hit.subtitle}</div>
                                </div>
                                <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-mono-num font-semibold text-amber-800 tabular-nums">
                                  {hit.code}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Zone 2 & 3: Mobile Search Trigger, Today's Date, Academic Year, Language Switcher, PWA Install */}
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <button
                type="button"
                data-testid="mobile-quick-search-toggle"
                aria-label={tri('چټکه پلټنه', 'جستجوی سریع', 'Quick search')}
                onClick={() => {
                  const nextOpen = !mobileSearchOpen;
                  setMobileSearchOpen(nextOpen);
                  if (nextOpen) {
                    setQuickOpen(true);
                    requestAnimationFrame(() => searchInputRef.current?.focus());
                  }
                }}
                className={`md:hidden rounded-lg border p-2 transition-colors cursor-pointer ${
                  mobileSearchOpen
                    ? 'border-teal-600 bg-teal-50 text-teal-900'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-teal-50'
                }`}
              >
                <Search className="w-4 h-4" />
              </button>

              <div
                data-testid="header-today-date"
                className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-teal-200/70 bg-teal-50/60 px-2.5 py-1 text-xs font-medium text-teal-900 whitespace-nowrap tabular-nums"
              >
                <Calendar className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                <span>{formattedToday}</span>
              </div>

              {db && db.schoolYears.length > 0 && (
                <div className="hidden sm:flex items-center gap-2">
                  <label htmlFor="global-school-year" className="text-xs text-slate-500 whitespace-nowrap">
                    {t.activeYear}:
                  </label>
                  <select
                    id="global-school-year"
                    value={activeYearId}
                    onChange={(e) => setActiveYearId(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-teal-600 focus:outline-none"
                  >
                    {db.schoolYears.map((yr) => (
                      <option key={yr.Id} value={yr.Id}>
                        {yr.YearName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div
                className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-100/80 p-0.5"
                role="group"
                aria-label="Language switcher"
              >
                {(
                  [
                    { code: 'ps', label: 'پښتو' },
                    { code: 'fa', label: 'دری' },
                    { code: 'en', label: 'EN' },
                  ] as { code: Language; label: string }[]
                ).map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => setLang(item.code)}
                    className={`rounded-md px-2 sm:px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      lang === item.code
                        ? 'bg-white text-teal-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <PWAInstallButton />
            </div>
          </div>
        </header>

        <main ref={mainRef} className="flex-1 px-4 py-6 lg:px-8 max-w-[1440px] w-full mx-auto">
          <div className="hidden print:flex items-center justify-between border-b border-slate-300 pb-3 mb-5">
            <div>
              <div className="text-xs font-semibold text-teal-800">{schoolName}</div>
              <div className="text-lg font-bold text-slate-900">{t.modules[activeModule]}</div>
            </div>
            <div className="text-end text-xs text-slate-600">
              <div>
                {t.activeYear}:{' '}
                {db?.schoolYears.find((y) => y.Id === activeYearId)?.YearName || ''}
              </div>
              <div>{formattedToday}</div>
            </div>
          </div>
          {permissionNotice && (
            <div
              role="alert"
              data-testid="permission-denied-banner"
              className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900 no-print"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                <span>{permissionNotice}</span>
              </div>
              <button
                type="button"
                onClick={clearPermissionNotice}
                aria-label={t.close}
                className="rounded p-1 hover:bg-rose-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {isLicenseExpired && (
            <div
              role="alert"
              data-testid="license-expired-banner"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-950 no-print"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-bold">
                    {tri(
                      `د دې ښوونځي د فعالیت وخت پای ته رسېدلی دی${licenseExpiresAt ? ` (پای: ${licenseExpiresAt})` : ''}`,
                      `مدت فعالیت این مکتب به پایان رسیده است${licenseExpiresAt ? ` (پایان: ${licenseExpiresAt})` : ''}`,
                      `School license duration expired${licenseExpiresAt ? ` (Ended: ${licenseExpiresAt})` : ''}`,
                    )}
                  </div>
                  <p className="text-[11px] text-rose-900">
                    {tri(
                      'سیستم اوس یوازې د لیدلو په حالت کې دی — نوي معلومات نشئ ثبتولی، سمولی یا حذفولی. د تمدید لپاره له مالک سره اړیکه ونیسئ (0747844817).',
                      'سیستم فقط در حالت مشاهده است — ثبت، ویرایش یا حذف معلومات ممکن نیست. برای تمدید تماس بگیرید (0747844817).',
                      'System is locked in Read-Only mode. Adding, editing, or deleting data is disabled until renewed.',
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="renew-license-btn"
                onClick={() => setRenewalMode(true)}
                className="rounded-lg bg-rose-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {tri('نوی کوډ داخلول / تمدید', 'وارد کردن کود جدید / تمدید', 'Renew License')}
              </button>
            </div>
          )}
          {isDemoMode && (
            <div
              role="status"
              data-testid="demo-mode-banner"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#0B3B66]/25 bg-[#EAF2F8] px-4 py-2.5 text-xs font-medium text-[#082B4C] no-print"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <Eye className="w-4 h-4 text-[#0B3B66] shrink-0" />
                <span>
                  {tri(
                    'Demo حالت (یوازې کتنه) — دلته نمونه يي معلومات دي او هېڅ تغیرات، ثبت، سمون یا حذف نشي راتلای.',
                    'حالت Demo (فقط مشاهده) — معلومات نمونه‌ای است و هیچ تغییر، ثبت یا حذفی ممکن نیست.',
                    'Demo Preview Mode (Read-Only) — Sample school data is displayed. Adding, editing, or deleting records is disabled.',
                  )}
                </span>
              </div>
              <button
                type="button"
                data-testid="exit-demo-btn"
                onClick={exitDemoMode}
                className="rounded-lg bg-[#0B3B66] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#082B4C] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {tri('له Demo وتل / خپل ښوونځی ثبتول', 'خروج از Demo / ثبت مکتب', 'Exit Demo / Register School')}
              </button>
            </div>
          )}
          {activeModuleReadOnly && (
            <div
              role="status"
              data-testid="module-readonly-banner"
              className="mb-4 flex items-center gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-950 no-print"
            >
              <Eye className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                {tri(
                  'په دې برخه کې ستاسو حالت یوازې لیدونکی (Read-Only) دی — تاسو معلومات کتلی شئ خو هېڅ بدلون، ثبت یا حذف نشئ کولی.',
                  'در این بخش وضعیت شما فقط بیننده (Read-Only) است — می‌توانید معلومات را ببینید اما تغییری ایجاد کرده نمی‌توانید.',
                  'View-Only Mode: You can view records in this module, but creating, editing, or deleting is disabled.',
                )}
              </span>
            </div>
          )}
          {!isDemoMode && !userAccess.isFullAdmin && !activeModuleReadOnly && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2 text-[11px] text-amber-900 no-print">
              <span>
                {tri('اکاونټ محدودیت:', 'محدودیت اکانت:', 'Account Permissions:')}{' '}
                {userAccess.restrictions.canCreate ? tri('اضافه ✓', 'ثبت ✓', 'Create ✓') : tri('اضافه ✗', 'ثبت ✗', 'Create ✗')} ·{' '}
                {userAccess.restrictions.canEdit ? tri('سمون ✓', 'ویرایش ✓', 'Edit ✓') : tri('سمون ✗', 'ویرایش ✗', 'Edit ✗')} ·{' '}
                {userAccess.restrictions.canDelete ? tri('ړنګول ✓', 'حذف ✓', 'Delete ✓') : tri('ړنګول ✗', 'حذف ✗', 'Delete ✗')} ·{' '}
                {userAccess.restrictions.canExport ? tri('صادرول ✓', 'صادرات ✓', 'Export ✓') : tri('صادرول ✗', 'صادرات ✗', 'Export ✗')}
                {userAccess.assignedClassSectionIds.length > 0 && db && (
                  <>
                    {' '}·{' '}
                    <strong className="font-semibold">
                      {tri('ټاکلی ټولګی:', 'صنف اختصاصی:', 'Assigned Class:')}{' '}
                      {userAccess.assignedClassSectionIds
                        .map((csId) => {
                          const cs = db.classSections.find((x) => x.Id === csId);
                          return formatClassSectionLabel(cs, db.classes, db.sections, csId);
                        })
                        .join('، ')}
                    </strong>
                  </>
                )}
              </span>
            </div>
          )}
          {children}
        </main>

        {!isOnline && (
          <div
            role="status"
            data-testid="offline-status-icon"
            title={t.offlineBadge}
            aria-label={t.offlineBadge}
            className="fixed bottom-4 start-4 z-50 flex items-center justify-center rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-amber-700 shadow-sm no-print"
          >
            <WifiOff className="w-4 h-4" aria-hidden="true" />
          </div>
        )}
      </div>
    </div>
  );
};
