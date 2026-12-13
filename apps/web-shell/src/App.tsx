import React, { Component, Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  DEMO_CREDENTIALS,
  DEMO_IDS,
  type BookingResponse,
  type DemoScenario,
  type LanguageCode,
  type Role,
  type TourSummary,
} from '@excursions/shared-types';
import {
  BottomSheet,
  Button,
  CopperButton,
  GhostButton,
  GlassCard,
  Icon,
  IncomingCallModal,
  Modal,
  PhoneConsentField,
  QRTicket,
  SimulationBadge,
  StatusChip,
  ToastStack,
  type IncomingCallPreviewDto,
  type PickupShareStatusDto,
  type ToastItem,
  createApiClient,
  getApiMode,
  getBffBaseUrl,
  useAppEvent,
  validateE164Phone,
} from '@excursions/ui-kit';
import { AdminOpsViews } from './AdminOpsViews';
import { DevLoaderPage } from './DevLoaderPage';
import { LandingPage } from './LandingPage';

const TourSearchMfe = lazy(() => import('mfe_tour_search/TourSearchApp'));
const LivePickupMfe = lazy(() => import('mfe_live_pickup/LivePickupApp'));
const GuideCheckinMfe = lazy(() => import('mfe_guide_checkin/GuideCheckinApp'));

class MfeBoundary extends Component<{ name: string; children: React.ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-3xl border border-[var(--risk-border)] bg-[var(--risk-surface)] p-6 text-sm text-[var(--risk)]">
          Remote MFE <strong>{this.props.name}</strong> could not be reached. Ensure all MFE preview servers are running.
        </div>
      );
    }
    return this.props.children;
  }
}

const RoleRouteGuard: React.FC<{
  allowed: Role[];
  userRole: Role | null;
  onRequireLogin: () => void;
  children: React.ReactNode;
}> = ({ allowed, userRole, onRequireLogin, children }) => {
  if (!userRole) {
    return (
      <GlassCard className="p-10 text-center space-y-4 max-w-lg mx-auto">
        <h2 className="font-display-italic text-xl font-bold text-[var(--text-primary)]">Sign In Required</h2>
        <p className="text-sm text-[var(--text-secondary)]">Authenticate to access this workspace.</p>
        <CopperButton onClick={onRequireLogin}>Sign In</CopperButton>
      </GlassCard>
    );
  }
  if (!allowed.includes(userRole)) {
    return (
      <div
        data-testid="rbac-forbidden"
        role="alert"
        className="rounded-3xl bg-[var(--risk-surface)] border-2 border-[var(--risk)] p-8 text-center space-y-3 max-w-lg mx-auto"
      >
        <StatusChip label="403 FORBIDDEN — ROLE GUARD" tone="rose" />
        <h2 className="font-display-italic text-xl font-bold text-[var(--text-primary)]">Access Restricted</h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Your signed-in role (<strong className="text-[var(--risk)]">{userRole}</strong>) cannot open this route. Server RBAC also enforces this boundary on all API calls.
        </p>
      </div>
    );
  }
  return <>{children}</>;
};

const PickupRouteWrapper: React.FC<{
  bffUrl: string;
  token: string | null;
  defaultDepId: string;
  refreshNonce: number;
}> = ({ bffUrl, defaultDepId, refreshNonce, token }) => {
  const { departureId } = useParams();
  return <LivePickupMfe token={token} bffUrl={bffUrl} departureId={departureId ?? defaultDepId} refreshNonce={refreshNonce} />;
};

const SharePickupRoute: React.FC<{ bffUrl: string }> = ({ bffUrl }) => {
  const { token: shareToken } = useParams();
  const navigate = useNavigate();
  const api = useMemo(() => createApiClient(bffUrl), [bffUrl]);
  const [status, setStatus] = useState<PickupShareStatusDto | null>(null);
  const [expiredMsg, setExpiredMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!shareToken) return;
    setLoading(true);
    setExpiredMsg(null);
    void api
      .getSharePickupStatus(shareToken)
      .then(setStatus)
      .catch((err) => setExpiredMsg(err instanceof Error ? err.message : 'Share link expired or invalid.'))
      .finally(() => setLoading(false));
  }, [api, shareToken]);

  if (loading) {
    return <div className="p-8 text-center text-sm text-[var(--text-muted)]">Loading shared pickup status...</div>;
  }
  if (expiredMsg || !status) {
    return (
      <div
        data-testid="share-expired-card"
        className="max-w-lg mx-auto rounded-3xl border-2 border-[var(--risk)] bg-[var(--risk-surface)] p-8 text-center space-y-3"
      >
        <StatusChip label="SHARE LINK EXPIRED" tone="rose" />
        <h2 className="font-display-italic text-xl font-bold text-[var(--text-primary)]">Live Pickup Share Link Expired</h2>
        <p className="text-sm text-[var(--text-secondary)]">
          {expiredMsg ?? 'This temporary pickup link has expired or could not be found.'}
        </p>
        <GhostButton size="sm" onClick={() => navigate('/tours')}>
          Explore Tours
        </GhostButton>
      </div>
    );
  }
  return (
    <GlassCard data-testid="share-valid-card" className="max-w-xl mx-auto p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatusChip label="READ-ONLY SHARED PICKUP · ZERO PII" tone="sky" />
        <StatusChip
          label={status.guideStatus}
          tone={status.guideStatus === 'ARRIVED' ? 'emerald' : status.guideStatus === 'EN_ROUTE' ? 'amber' : 'slate'}
        />
      </div>
      <h2 className="font-display-italic text-2xl font-bold text-[var(--text-primary)]">{status.tourTitle}</h2>
      <p className="text-sm font-semibold text-[var(--accent-hover)]">{status.statusLabel}</p>
      <div className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-4 text-xs space-y-1.5">
        <p className="font-bold text-[var(--text-primary)]">Pickup Jetty: {status.pickupPoint.name}</p>
        <p className="font-mono text-[var(--text-muted)]">
          {status.pickupPoint.lat.toFixed(4)}, {status.pickupPoint.lng.toFixed(4)}
        </p>
        <p className="text-[var(--text-muted)]">
          Scheduled start: {new Date(status.startsAt).toLocaleString()} · Link expires{' '}
          {new Date(status.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </p>
      </div>
    </GlassCard>
  );
};

function isUsableToken(tok: string | null, mode: 'mock' | 'real'): boolean {
  if (!tok) return false;
  if (mode === 'real' && tok.startsWith('mock-jwt-')) return false;
  if (tok.startsWith('mock-jwt-')) return true;
  const parts = tok.split('.');
  if (parts.length < 2) return mode === 'mock';
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(b64)) as { exp?: number };
    if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now() + 15_000) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export const App: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const bffUrl = getBffBaseUrl();
  const apiMode = getApiMode();

  const [pickupDepId, setPickupDepId] = useState<string>(DEMO_IDS.departures.alleppeyMorning);
  const [token, setToken] = useState<string | null>(() => {
    const saved = localStorage.getItem('ke_token');
    if (isUsableToken(saved, apiMode)) return saved;
    localStorage.removeItem('ke_token');
    localStorage.removeItem('ke_user');
    return null;
  });
  const [user, setUser] = useState<{ id: string; email: string; fullName: string; role: Role } | null>(() => {
    const saved = localStorage.getItem('ke_token');
    if (!isUsableToken(saved, apiMode)) return null;
    const raw = localStorage.getItem('ke_user');
    return raw ? JSON.parse(raw) : null;
  });
  const [demoPassword, setDemoPassword] = useState('');
  const [loginModal, setLoginModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [demoOpen, setDemoOpen] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [demoResults, setDemoResults] = useState<Record<string, string>>({});
  const [storyStep, setStoryStep] = useState(0);
  const [sailSpeed, setSailSpeed] = useState<1 | 5 | 10>(10);
  const [incomingCall, setIncomingCall] = useState<IncomingCallPreviewDto | null>(null);
  const [callRespondBusy, setCallRespondBusy] = useState(false);
  const [voiceCountry, setVoiceCountry] = useState('+91');
  const [voicePhone, setVoicePhone] = useState('9876541234');
  const [voiceLang, setVoiceLang] = useState<LanguageCode>('en');
  const [voiceConsent, setVoiceConsent] = useState(false);
  const [voiceSaveMsg, setVoiceSaveMsg] = useState<string | null>(null);
  const [installPromptEvent, setInstallPromptEvent] = useState<any>(null);
  const [installDismissed, setInstallDismissed] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [scrolled, setScrolled] = useState(false);
  const [uiLanguage, setUiLanguage] = useState<LanguageCode>('en');
  const [initialTours, setInitialTours] = useState<TourSummary[]>([]);
  const [toursFetchError, setToursFetchError] = useState<string | null>(null);

  const api = useMemo(() => createApiClient(bffUrl, token), [bffUrl, token]);

  const smoothNavigate = useCallback(
    (to: string) => {
      const doc = document as Document & { startViewTransition?: (cb: () => void) => void };
      const prefersReduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!prefersReduced && typeof doc.startViewTransition === 'function') {
        doc.startViewTransition(() => navigate(to));
      } else {
        navigate(to);
      }
    },
    [navigate],
  );

  const loadInitialTours = useCallback(async () => {
    setToursFetchError(null);
    try {
      const res = await api.listTours({});
      setInitialTours(res.tours);
    } catch (err) {
      setToursFetchError(err instanceof Error ? err.message : 'Unable to reach BFF catalog');
    }
  }, [api]);

  useEffect(() => {
    document.documentElement.classList.add('dark');
    void loadInitialTours();
  }, [loadInitialTours]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onAuthExpired = () => {
      setToken(null);
      setUser(null);
      localStorage.removeItem('ke_token');
      localStorage.removeItem('ke_user');
      setLoginModal(true);
      setToasts((prev) => [
        {
          id: crypto.randomUUID(),
          title: 'Session Expired',
          body: 'Previous session token expired or was invalidated. Please sign in again.',
          tone: 'info',
        },
        ...prev.slice(0, 3),
      ]);
    };
    window.addEventListener('ke:auth-expired', onAuthExpired);
    return () => window.removeEventListener('ke:auth-expired', onAuthExpired);
  }, []);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  useEffect(() => {
    const onUp = () => setIsOnline(true);
    const onDown = () => setIsOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, []);

  useEffect(() => {
    if (!token || !user || user.role === 'GUIDE') {
      setNotifications([]);
      return;
    }
    void api.listNotifications().then(setNotifications).catch(() => undefined);
  }, [api, token, user, refreshNonce]);

  useEffect(() => {
    if (api.mode === 'real' || !token || !user) {
      setIncomingCall(null);
      return;
    }
    const syncVoice = () => {
      void api
        .getVoicePreferences(user.id)
        .then((pref) => {
          setVoiceConsent(pref.voiceCallConsent);
          setVoiceLang(pref.preferredLanguage);
          if (pref.phoneE164 && pref.phoneE164.startsWith('+91')) {
            setVoiceCountry('+91');
            setVoicePhone(pref.phoneE164.slice(3));
          }
        })
        .catch(() => undefined);
      if (user.role === 'TOURIST') {
        void api.getIncomingCallPreview().then(setIncomingCall).catch(() => undefined);
      } else {
        setIncomingCall(null);
      }
      if (user.role === 'TOURIST' || user.role === 'ADMIN') {
        void api.listNotifications().then(setNotifications).catch(() => undefined);
      }
    };
    syncVoice();
    return api.subscribeVoiceEvents(syncVoice);
  }, [api, token, user, refreshNonce]);

  const pushToast = (t: Omit<ToastItem, 'id'>) => {
    const id = crypto.randomUUID();
    setToasts((prev) => [{ id, ...t }, ...prev].slice(0, 4));
    setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), 5000);
  };

  useAppEvent('notification:received', (ev) => {
    pushToast({ title: ev.title, body: ev.body, tone: ev.tone });
    setNotifications((prev) => [{ id: ev.id, title: ev.title, body: ev.body, createdAt: new Date().toISOString() }, ...prev]);
  });

  useAppEvent('guide:arrived', (ev) => {
    pushToast({ title: 'Guide Arrived', body: `Pickup confirmed at ${new Date(ev.arrivedAt).toLocaleTimeString()}`, tone: 'success' });
  });

  const loginAs = async (roleKey: 'tourist' | 'guide' | 'admin') => {
    const creds = DEMO_CREDENTIALS[roleKey];
    try {
      const data =
        apiMode === 'real'
          ? await api.login(`${roleKey}@demo.test`, demoPassword.trim() || creds.password)
          : await api.login(creds.email, creds.password);
      setDemoPassword('');
      setToken(data.accessToken);
      setUser(data.user);
      localStorage.setItem('ke_token', data.accessToken);
      localStorage.setItem('ke_user', JSON.stringify(data.user));
      setLoginModal(false);
      if (data.user.role === 'ADMIN') navigate('/admin/weather');
      else if (data.user.role === 'GUIDE') navigate('/guide');
      else navigate('/tours');
    } catch {
      pushToast({ title: 'Login Failed', body: 'Check BFF connectivity or switch VITE_API_MODE=mock', tone: 'error' });
    }
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    localStorage.removeItem('ke_offline_bookings');
    localStorage.removeItem('ke_token');
    localStorage.removeItem('ke_user');
    navigate('/tours');
  };

  const runDemoAction = async (label: string, fn: () => Promise<unknown>) => {
    if (!token || user?.role !== 'ADMIN') return;
    setDemoResults((prev) => ({ ...prev, [label]: 'Running...' }));
    try {
      await fn();
      setDemoResults((prev) => ({ ...prev, [label]: 'OK' }));
      setRefreshNonce((n) => n + 1);
    } catch (err) {
      setDemoResults((prev) => ({ ...prev, [label]: err instanceof Error ? err.message : 'ERR' }));
    }
  };

  const triggerScenario = (label: string, scenario: DemoScenario) =>
    void runDemoAction(label, () => api.triggerDemo(scenario, DEMO_IDS.departures.alleppeyMorning));

  const STORY_STEPS = [
    { label: 'Reset Demo Scenario', run: () => api.triggerDemo('RESET_DEMO', DEMO_IDS.departures.alleppeyMorning), route: '/tours' },
    { label: 'Start Boat Sail (10x)', run: () => api.startSail(DEMO_IDS.departures.alleppeyMorning, 10), route: '/pickup' },
    {
      label: 'Trigger Arrival Calls',
      run: () => api.triggerArrivalCalls(DEMO_IDS.departures.alleppeyMorning, '13131313-1313-4131-8131-131313131303'),
      route: '/admin/calls',
    },
    { label: 'Confirm Shuttle Arrived', run: () => api.triggerDemo('MARK_PICKUP_ARRIVED', DEMO_IDS.departures.alleppeyMorning), route: '/pickup' },
    { label: 'Inject Monsoon RAIN', run: () => api.evaluateWeather(DEMO_IDS.departures.alleppeyMorning, 'RAIN'), route: '/admin/weather' },
    { label: 'Trigger +25m Missing Guide', run: () => api.triggerDemo('ADVANCE_CLOCK_MISSING_GUIDE', DEMO_IDS.departures.alleppeyMorning), route: '/admin/alerts' },
    { label: 'Import Legacy CSV', run: () => api.triggerDemo('RUN_LEGACY_CSV_SYNC', DEMO_IDS.departures.alleppeyMorning), route: '/admin/legacy' },
  ];

  const handleNextStoryStep = async () => {
    const idx = storyStep % STORY_STEPS.length;
    const step = STORY_STEPS[idx];
    await runDemoAction(`Story-${idx + 1}`, step.run);
    setStoryStep(idx + 1);
    navigate(step.route);
  };

  const triggerPwaInstall = async () => {
    if (!installPromptEvent?.prompt) return;
    await installPromptEvent.prompt();
    setInstallPromptEvent(null);
  };

  const isRoute = (prefix: string) => location.pathname.startsWith(prefix);
  const isLanding = location.pathname === '/';

  const navBtn = (active: boolean) =>
    `min-h-[40px] px-3 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
      active
        ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-bold shadow-[var(--shadow-glow)]'
        : 'font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-glass)]'
    }`;

  const offlineBookings: BookingResponse[] = useMemo(() => {
    try {
      const raw = localStorage.getItem('ke_offline_bookings');
      return raw ? (JSON.parse(raw) as BookingResponse[]) : [];
    } catch {
      return [];
    }
  }, [refreshNonce, location.pathname]);

  const jumpToLandingSection = (id: string) => {
    setMobileMenuOpen(false);
    if (location.pathname !== '/') {
      smoothNavigate('/');
      setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }), 180);
    } else {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div
      id="app-shell-content"
      className="min-h-screen w-full max-w-full overflow-x-clip flex flex-col bg-[var(--bg-base)] text-[var(--text-primary)]"
    >
        <ToastStack items={toasts} onDismiss={(id) => setToasts((p) => p.filter((x) => x.id !== id))} />

        {!isOnline && (
          <div
            role="status"
            className="bg-[var(--watch-surface)] border-b border-[var(--watch-border)] text-[var(--watch)] px-4 py-2 text-xs font-bold flex items-center justify-center gap-2"
          >
            <Icon name="wifiOff" className="w-4 h-4" />
            Offline Mode — Displaying PWA cached app shell &amp; saved QR passes
          </div>
        )}

        {installPromptEvent && !installDismissed && (
          <div className="bg-[var(--bg-raised)] border-b border-[var(--accent)]/40 text-[var(--text-primary)] px-4 py-2 text-xs font-semibold flex flex-wrap items-center justify-center gap-3">
            <span>Install TideWatch for offline QR tickets &amp; instant pickup updates.</span>
            <CopperButton size="sm" onClick={() => void triggerPwaInstall()}>
              Install App
            </CopperButton>
            <button type="button" onClick={() => setInstallDismissed(true)} className="underline text-[11px] text-[var(--text-muted)]">
              Not now
            </button>
          </div>
        )}

        {/* Sticky Transparent -> Glass Header */}
        <header
          className={`sticky top-0 z-30 transition-all duration-200 ${
            scrolled || !isLanding
              ? 'ch-glass-strong border-b border-[var(--border-soft)]'
              : 'bg-transparent border-b border-transparent'
          }`}
        >
          <div className="w-full px-3 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => smoothNavigate('/')}
              className="flex items-center gap-3 text-left min-w-0 flex-1 md:flex-none md:shrink-0 min-h-[48px] group"
            >
              <div
                className="h-11 w-11 sm:h-12 sm:w-12 rounded-2xl border border-[var(--border-strong)] flex items-center justify-center shadow-[var(--shadow-glow)] shrink-0 overflow-hidden bg-[var(--bg-base)] group-hover:scale-105 ch-ease"
              >
                <svg viewBox="0 0 64 64" className="w-9 h-9" aria-hidden="true">
                  <defs>
                    <linearGradient id="twHeaderEmblem" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#FFB27A" />
                      <stop offset="60%" stopColor="#E8743B" />
                      <stop offset="100%" stopColor="#8A2F0E" />
                    </linearGradient>
                  </defs>
                  <circle cx="32" cy="24" r="14" fill="url(#twHeaderEmblem)" opacity="0.28" />
                  <path d="M12 36 L52 36 L47 26 L19 26 Z" fill="#F6EFE8" />
                  <path d="M14 32 L50 32" stroke="#E8743B" strokeWidth="2.8" />
                  <path d="M8 44 Q20 38 32 44 T56 44 L52 54 L12 54 Z" fill="#0E3A44" stroke="#CFEFF0" strokeWidth="1.6" />
                </svg>
              </div>
              <div className="min-w-0">
                <span className="block font-display-italic text-xl sm:text-2xl lg:text-[1.65rem] font-extrabold tracking-tight leading-none truncate">
                  <span className="text-[var(--text-primary)]">Tide</span>
                  <span className="text-[var(--accent-hover)]">Watch</span>
                </span>
                <span className="block text-[10px] sm:text-[11px] font-mono font-semibold text-[var(--text-muted)] mt-1 truncate">
                  Copper Horizon · {apiMode === 'mock' ? 'MOCK' : 'LIVE BFF'}
                </span>
              </div>
            </button>

            {/* Desktop Navigation */}
            <div className="max-md:hidden">
              <nav aria-label="Primary navigation" className="flex items-center gap-1 ch-glass p-1 rounded-2xl">
                {isLanding && !user ? (
                  <>
                    <button type="button" onClick={() => smoothNavigate('/tours')} className={navBtn(false)}>
                      Tours
                    </button>
                    <button type="button" onClick={() => jumpToLandingSection('destinations')} className={navBtn(false)}>
                      Destinations
                    </button>
                    <button type="button" onClick={() => smoothNavigate('/pickup')} className={navBtn(false)}>
                      Live pickup
                    </button>
                    <button type="button" onClick={() => jumpToLandingSection('how-it-works')} className={navBtn(false)}>
                      How it works
                    </button>
                    <button type="button" onClick={() => jumpToLandingSection('faq')} className={navBtn(false)}>
                      FAQ
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={() => smoothNavigate('/tours')} className={navBtn(isRoute('/tours'))}>
                      Tours
                    </button>
                    <button type="button" onClick={() => smoothNavigate('/pickup')} className={navBtn(isRoute('/pickup'))}>
                      Live Pickup
                    </button>
                    <button type="button" onClick={() => smoothNavigate('/guide')} className={navBtn(isRoute('/guide'))}>
                      Guide
                    </button>
                    <button type="button" onClick={() => smoothNavigate('/account')} className={navBtn(isRoute('/account'))}>
                      Passes
                    </button>
                    {user?.role === 'ADMIN' && (
                      <>
                        <span className="w-px h-4 bg-[var(--border-strong)] mx-0.5" />
                        <button type="button" onClick={() => navigate('/admin/weather')} className={navBtn(isRoute('/admin/weather'))}>
                          Weather AI
                        </button>
                        <button type="button" onClick={() => navigate('/admin/alerts')} className={navBtn(isRoute('/admin/alerts'))}>
                          Alerts
                        </button>
                        <button type="button" onClick={() => navigate('/admin/calls')} className={navBtn(isRoute('/admin/calls'))}>
                          Calls
                        </button>
                        <button type="button" onClick={() => navigate('/admin/legacy')} className={navBtn(isRoute('/admin/legacy'))}>
                          Legacy CSV
                        </button>
                      </>
                    )}
                  </>
                )}
              </nav>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {apiMode === 'mock' && (
                <div className="max-lg:hidden">
                  <SimulationBadge mode="SIMULATION" label="SIMULATION API" />
                </div>
              )}

              <div className="relative">
                <button
                  type="button"
                  aria-label={notifications.length > 0 ? `Notifications (${notifications.length} unread)` : 'Notifications'}
                  onClick={() => setNotifOpen((o) => !o)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl ch-glass text-[var(--text-primary)] hover:border-[var(--border-strong)] ch-ease"
                >
                  <Icon name="bell" className="w-4 h-4" />
                </button>
                {notifications.length > 0 && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[10px] font-bold flex items-center justify-center"
                  >
                    {notifications.length}
                  </span>
                )}
                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 rounded-3xl ch-glass-strong border border-[var(--border-strong)] shadow-[var(--shadow-glass)] p-4 z-50 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-extrabold text-[var(--text-primary)]">Notifications</p>
                      <button type="button" onClick={() => setNotifOpen(false)} className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                        Close
                      </button>
                    </div>
                    {notifications.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">No notifications yet.</p>
                    ) : (
                      notifications.slice(0, 5).map((n, i) => (
                        <div key={n.id ?? i} className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-3 text-xs">
                          <p className="font-bold text-[var(--text-primary)]">{n.title}</p>
                          <p className="text-[var(--text-secondary)] mt-0.5">{n.body}</p>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {user ? (
                <div className="flex items-center gap-2 shrink-0">
                  <div className="max-sm:hidden">
                    <StatusChip label={`${user.fullName} · ${user.role}`} tone="emerald" />
                  </div>
                  <GhostButton size="sm" onClick={logout}>
                    Sign out
                  </GhostButton>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <GhostButton size="sm" onClick={() => setLoginModal(true)}>
                    <Icon name="user" className="w-3.5 h-3.5" />
                    <span>Demo Sign In</span>
                  </GhostButton>
                  {isLanding && (
                    <CopperButton size="sm" className="max-sm:hidden" onClick={() => smoothNavigate('/tours')}>
                      Book a tour
                    </CopperButton>
                  )}
                </div>
              )}

              {/* Mobile drawer menu button */}
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => setMobileMenuOpen(true)}
                className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl ch-glass text-[var(--text-primary)]"
              >
                <Icon name="sliders" className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Main Route Outlet with smooth transition */}
        <main className={isLanding ? 'flex-1 w-full pb-24 md:pb-0' : 'flex-1 w-full px-3 sm:px-6 lg:px-8 py-5 pb-32 md:pb-20'}>
          <div key={location.pathname} className="ch-page-enter w-full">
            <Routes>
              <Route
                path="/"
                element={
                  <LandingPage
                    tours={initialTours}
                    fetchError={toursFetchError}
                    onRetryTours={() => void loadInitialTours()}
                    language={uiLanguage}
                    onLanguageChange={setUiLanguage}
                    onNavigate={(to) => smoothNavigate(to)}
                  />
                }
              />
            <Route path="/dev/loader" element={<DevLoaderPage />} />
            <Route path="/bookings/:bookingId/reschedule" element={<Navigate to="/tours" replace />} />
            <Route
              path="/tours"
              element={
                <MfeBoundary name="mfe-tour-search">
                  <Suspense fallback={<div className="p-8 text-center text-sm text-[var(--text-secondary)]">Loading Tour Search MFE...</div>}>
                    <TourSearchMfe
                      bffUrl={bffUrl}
                      token={token}
                      user={user}
                      userRole={user?.role}
                      refreshNonce={refreshNonce}
                      onOpenPickup={(depId: string) => {
                        setPickupDepId(depId);
                        navigate(`/pickup/${depId}`);
                      }}
                      onOpenShare={(tok: string) => navigate(`/share/${tok}`)}
                      onRequireLogin={() => setLoginModal(true)}
                    />
                  </Suspense>
                </MfeBoundary>
              }
            />
            <Route
              path="/pickup"
              element={
                <MfeBoundary name="mfe-live-pickup">
                  <Suspense fallback={<div className="p-8 text-center text-sm text-[var(--text-secondary)]">Loading Live Pickup MFE...</div>}>
                    <LivePickupMfe token={token} bffUrl={bffUrl} departureId={pickupDepId} refreshNonce={refreshNonce} />
                  </Suspense>
                </MfeBoundary>
              }
            />
            <Route
              path="/pickup/:departureId"
              element={
                <MfeBoundary name="mfe-live-pickup">
                  <Suspense fallback={<div className="p-8 text-center text-sm text-[var(--text-secondary)]">Loading Live Pickup MFE...</div>}>
                    <PickupRouteWrapper token={token} bffUrl={bffUrl} defaultDepId={pickupDepId} refreshNonce={refreshNonce} />
                  </Suspense>
                </MfeBoundary>
              }
            />
            <Route
              path="/guide"
              element={
                <RoleRouteGuard allowed={['GUIDE', 'ADMIN']} userRole={user?.role ?? null} onRequireLogin={() => setLoginModal(true)}>
                  <MfeBoundary name="mfe-guide-checkin">
                    <Suspense fallback={<div className="p-8 text-center text-sm text-[var(--text-secondary)]">Loading Guide Check-In MFE...</div>}>
                      <GuideCheckinMfe
                        bffUrl={bffUrl}
                        token={token}
                        userRole={user?.role}
                        refreshNonce={refreshNonce}
                        onRequireLogin={() => setLoginModal(true)}
                      />
                    </Suspense>
                  </MfeBoundary>
                </RoleRouteGuard>
              }
            />
            <Route
              path="/account"
              element={
                <div className="space-y-6">
                  <GlassCard className="p-6 space-y-2">
                    <h2 className="font-display-italic text-xl font-bold text-[var(--text-primary)]">Account &amp; Offline PWA Settings</h2>
                    <p className="text-xs text-[var(--text-muted)]">
                      API Mode: <strong className="text-[var(--text-primary)]">{apiMode.toUpperCase()}</strong> · Status:{' '}
                      <strong className="text-[var(--text-primary)]">{isOnline ? 'Online' : 'Offline'}</strong>
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      Active Session: {user ? `${user.fullName} (${user.email}, role=${user.role})` : 'Guest (not signed in)'}
                    </p>
                  </GlassCard>

                  {user && (
                    <GlassCard className="p-6 space-y-3">
                      <h3 className="font-display-italic text-lg font-bold text-[var(--text-primary)]">
                        Arrival Voice Alert Preferences (F11)
                      </h3>
                      <PhoneConsentField
                        countryCode={voiceCountry}
                        nationalPhone={voicePhone}
                        preferredLanguage={voiceLang}
                        voiceConsent={voiceConsent}
                        onChangeCountryCode={setVoiceCountry}
                        onChangeNationalPhone={setVoicePhone}
                        onChangeLanguage={setVoiceLang}
                        onChangeConsent={setVoiceConsent}
                      />
                      <div className="flex flex-wrap items-center gap-3">
                        <CopperButton
                          size="sm"
                          onClick={async () => {
                            const check = validateE164Phone(voiceCountry, voicePhone);
                            if (!check.valid) {
                              setVoiceSaveMsg(check.error ?? 'Invalid E.164 phone number');
                              return;
                            }
                            const updated = await api.updateVoicePreferences(
                              {
                                phoneE164: check.e164 ?? undefined,
                                preferredLanguage: voiceLang,
                                voiceCallConsent: Boolean(voiceConsent && check.e164),
                              },
                              user.id,
                            );
                            setVoiceConsent(updated.voiceCallConsent);
                            setVoiceSaveMsg(
                              updated.voiceCallConsent
                                ? `Saved! Voice alerts enabled for ${updated.maskedPhone} (${updated.preferredLanguage.toUpperCase()}).`
                                : 'Saved! Automated voice calls turned off.',
                            );
                          }}
                        >
                          Save Voice Alert Settings
                        </CopperButton>
                        {voiceSaveMsg && (
                          <span data-testid="f11-account-voice-saved" className="text-xs font-bold text-[var(--go)]">
                            {voiceSaveMsg}
                          </span>
                        )}
                      </div>
                    </GlassCard>
                  )}

                  <div className="space-y-3">
                    <h3 className="font-display-italic text-lg font-bold text-[var(--text-primary)]">Offline-Cached QR Passes</h3>
                    {offlineBookings.filter((b) => b.ticket && b.status === 'CONFIRMED').length === 0 ? (
                      <p className="text-sm text-[var(--text-muted)]">Book a tour to cache your QR pass offline.</p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {offlineBookings
                          .filter((b) => b.ticket && b.status === 'CONFIRMED')
                          .map((b) => (
                            <QRTicket
                              key={b.id}
                              ticket={b.ticket!}
                              tourTitle={b.tourTitle}
                              startsAt={b.startsAt}
                              pickupPointName={b.pickupPointName}
                              seats={b.seats}
                              onTrackPickup={() => navigate(`/pickup/${b.departureId}`)}
                            />
                          ))}
                      </div>
                    )}
                  </div>
                </div>
              }
            />
            <Route
              path="/admin/weather"
              element={
                <RoleRouteGuard allowed={['ADMIN']} userRole={user?.role ?? null} onRequireLogin={() => setLoginModal(true)}>
                  <AdminOpsViews
                    tab="weather"
                    bffUrl={bffUrl}
                    token={token!}
                    refreshNonce={refreshNonce}
                    onDataChanged={() => setRefreshNonce((n) => n + 1)}
                  />
                </RoleRouteGuard>
              }
            />
            <Route
              path="/admin/alerts"
              element={
                <RoleRouteGuard allowed={['ADMIN']} userRole={user?.role ?? null} onRequireLogin={() => setLoginModal(true)}>
                  <AdminOpsViews
                    tab="alerts"
                    bffUrl={bffUrl}
                    token={token!}
                    refreshNonce={refreshNonce}
                    onDataChanged={() => setRefreshNonce((n) => n + 1)}
                  />
                </RoleRouteGuard>
              }
            />
            <Route
              path="/admin/calls"
              element={
                <RoleRouteGuard allowed={['ADMIN']} userRole={user?.role ?? null} onRequireLogin={() => setLoginModal(true)}>
                  <AdminOpsViews
                    tab="calls"
                    bffUrl={bffUrl}
                    token={token!}
                    refreshNonce={refreshNonce}
                    onDataChanged={() => setRefreshNonce((n) => n + 1)}
                  />
                </RoleRouteGuard>
              }
            />
            <Route
              path="/admin/legacy"
              element={
                <RoleRouteGuard allowed={['ADMIN']} userRole={user?.role ?? null} onRequireLogin={() => setLoginModal(true)}>
                  <AdminOpsViews
                    tab="legacy"
                    bffUrl={bffUrl}
                    token={token!}
                    refreshNonce={refreshNonce}
                    onDataChanged={() => setRefreshNonce((n) => n + 1)}
                  />
                </RoleRouteGuard>
              }
            />
            <Route path="/share/:token" element={<SharePickupRoute bffUrl={bffUrl} />} />
            <Route path="*" element={<Navigate to="/tours" replace />} />
            </Routes>
          </div>
        </main>

        {/* Mobile Bottom Navigation (390px viewport) */}
        <nav
          aria-label="Mobile bottom navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 ch-glass-strong border-t border-[var(--border-soft)] px-2 py-1.5"
        >
          <div className="flex items-center justify-around text-[11px] font-bold">
            <button
              type="button"
              onClick={() => navigate('/tours')}
              className={`min-h-[44px] min-w-[44px] px-3 flex flex-col items-center justify-center gap-0.5 rounded-xl ${
                isRoute('/tours') ? 'text-[var(--accent-hover)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon name="compass" className="w-5 h-5" />
              <span>Tours</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/pickup')}
              className={`min-h-[44px] min-w-[44px] px-3 flex flex-col items-center justify-center gap-0.5 rounded-xl ${
                isRoute('/pickup') ? 'text-[var(--accent-hover)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon name="bus" className="w-5 h-5" />
              <span>Pickup</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/guide')}
              className={`min-h-[44px] min-w-[44px] px-3 flex flex-col items-center justify-center gap-0.5 rounded-xl ${
                isRoute('/guide') ? 'text-[var(--accent-hover)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon name="qr" className="w-5 h-5" />
              <span>Guide</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/account')}
              className={`min-h-[44px] min-w-[44px] px-3 flex flex-col items-center justify-center gap-0.5 rounded-xl ${
                isRoute('/account') ? 'text-[var(--accent-hover)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon name="user" className="w-5 h-5" />
              <span>Passes</span>
            </button>
          </div>
        </nav>

        {/* Mobile Menu Sheet */}
        <BottomSheet open={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} title="Copper Horizon Navigation">
          <div className="grid grid-cols-2 gap-2.5">
            <GhostButton size="sm" onClick={() => { setMobileMenuOpen(false); navigate('/'); }}>Home Landing</GhostButton>
            <GhostButton size="sm" onClick={() => { setMobileMenuOpen(false); navigate('/tours'); }}>Tours</GhostButton>
            <GhostButton size="sm" onClick={() => { setMobileMenuOpen(false); navigate('/pickup'); }}>Live Pickup</GhostButton>
            <GhostButton size="sm" onClick={() => { setMobileMenuOpen(false); navigate('/guide'); }}>Guide App</GhostButton>
            <GhostButton size="sm" onClick={() => { setMobileMenuOpen(false); navigate('/account'); }}>Passes &amp; Settings</GhostButton>
            <GhostButton size="sm" onClick={() => jumpToLandingSection('faq')}>FAQ</GhostButton>
            {user?.role === 'ADMIN' && (
              <>
                <GhostButton size="sm" onClick={() => { setMobileMenuOpen(false); navigate('/admin/weather'); }}>Weather AI</GhostButton>
                <GhostButton size="sm" onClick={() => { setMobileMenuOpen(false); navigate('/admin/alerts'); }}>Alerts</GhostButton>
                <GhostButton size="sm" onClick={() => { setMobileMenuOpen(false); navigate('/admin/calls'); }}>Call Blast</GhostButton>
                <GhostButton size="sm" onClick={() => { setMobileMenuOpen(false); navigate('/admin/legacy'); }}>Legacy CSV</GhostButton>
              </>
            )}
          </div>
        </BottomSheet>

        {/* Admin Demo Control Panel */}
        {user?.role === 'ADMIN' && (
          <aside
            data-testid="demo-control-panel"
            className="fixed bottom-16 md:bottom-4 right-4 max-w-[calc(100vw-2rem)] sm:max-w-xl z-40 rounded-3xl ch-glass-strong border border-[var(--border-strong)] shadow-[var(--shadow-glass)] overflow-hidden"
          >
            <div className="px-4 py-2.5 flex items-center justify-between gap-3 border-b border-[var(--border-soft)]">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--accent-hover)] uppercase tracking-wider">
                <Icon name="sparkles" className="w-3.5 h-3.5" />
                <span>Demo Control Panel</span>
              </div>
              <button
                type="button"
                onClick={() => setDemoOpen((o) => !o)}
                className="text-[11px] font-bold px-2.5 py-1 rounded-xl ch-glass hover:border-[var(--accent)] text-[var(--text-primary)]"
              >
                {demoOpen ? 'Minimize' : 'Expand'}
              </button>
            </div>
            {demoOpen && (
              <div className="p-3.5 space-y-2.5">
                <div className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-[var(--watch)]">
                      Story Progress ({storyStep}/{STORY_STEPS.length})
                    </span>
                    <CopperButton size="sm" onClick={() => void handleNextStoryStep()}>
                      Next story step →
                    </CopperButton>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[var(--bg-glass)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] ch-ease"
                      style={{ width: `${Math.round((storyStep / STORY_STEPS.length) * 100)}%` }}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                  <button type="button" onClick={() => triggerScenario('Reset', 'RESET_DEMO')} className="px-2.5 py-1.5 rounded-xl ch-glass text-[var(--text-primary)] hover:border-[var(--border-strong)]">
                    Reset {demoResults.Reset ? `(${demoResults.Reset})` : ''}
                  </button>
                  <button type="button" onClick={() => triggerScenario('GPS', 'START_PICKUP_BUS')} className="px-2.5 py-1.5 rounded-xl bg-[var(--info-surface)] border border-[var(--info-border)] text-[var(--info)]">
                    Start GPS {demoResults.GPS ? `(${demoResults.GPS})` : ''}
                  </button>
                  <div className="inline-flex items-center gap-1 rounded-xl bg-[var(--water-mid)] border border-[var(--water-foam)]/30 px-1.5 py-1">
                    <button
                      type="button"
                      onClick={() => void runDemoAction('Sail', () => api.startSail(DEMO_IDS.departures.alleppeyMorning, sailSpeed))}
                      className="px-2 py-0.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)]"
                    >
                      Start boat sail {demoResults.Sail ? `(${demoResults.Sail})` : ''}
                    </button>
                    <select
                      aria-label="Boat sail speed"
                      value={sailSpeed}
                      onChange={(e) => setSailSpeed(Number(e.target.value) as 1 | 5 | 10)}
                      className="bg-[var(--bg-base)] text-[var(--watch)] rounded px-1 py-0.5 text-[10px]"
                    >
                      <option value={1}>1x</option>
                      <option value={5}>5x</option>
                      <option value={10}>10x</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void runDemoAction('ArrivalCalls', () =>
                        api.triggerArrivalCalls(DEMO_IDS.departures.alleppeyMorning, '13131313-1313-4131-8131-131313131303'),
                      )
                    }
                    className="px-2.5 py-1.5 rounded-xl bg-[var(--watch-surface)] border border-[var(--watch-border)] text-[var(--watch)]"
                  >
                    Trigger arrival calls {demoResults.ArrivalCalls ? `(${demoResults.ArrivalCalls})` : ''}
                  </button>
                  <button
                    type="button"
                    data-testid="demo-weather-mass-call"
                    onClick={() =>
                      void runDemoAction('WeatherMassCall', () =>
                        api.triggerWeatherCancellationCalls(
                          DEMO_IDS.departures.alleppeyMorning,
                          'Unclear squall forecast & unsafe water visibility',
                          true,
                        ),
                      )
                    }
                    className="px-2.5 py-1.5 rounded-xl bg-[var(--risk-surface)] border border-[var(--risk-border)] text-[var(--risk)]"
                  >
                    Cancel &amp; Mass Call {demoResults.WeatherMassCall ? `(${demoResults.WeatherMassCall})` : ''}
                  </button>
                  <button type="button" onClick={() => triggerScenario('Arrived', 'MARK_PICKUP_ARRIVED')} className="px-2.5 py-1.5 rounded-xl bg-[var(--go-surface)] border border-[var(--go-border)] text-[var(--go)]">
                    Mark Arrived {demoResults.Arrived ? `(${demoResults.Arrived})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => void runDemoAction('RAIN', () => api.evaluateWeather(DEMO_IDS.departures.alleppeyMorning, 'RAIN'))}
                    className="px-2.5 py-1.5 rounded-xl bg-[var(--risk-surface)] border border-[var(--risk-border)] text-[var(--risk)]"
                  >
                    Inject RAIN {demoResults.RAIN ? `(${demoResults.RAIN})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => void runDemoAction('WIND', () => api.evaluateWeather(DEMO_IDS.departures.alleppeyMorning, 'HIGH_WIND'))}
                    className="px-2.5 py-1.5 rounded-xl bg-[var(--risk-surface)] border border-[var(--risk-border)] text-[var(--risk)]"
                  >
                    HIGH_WIND {demoResults.WIND ? `(${demoResults.WIND})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => void runDemoAction('SEA', () => api.evaluateWeather(DEMO_IDS.departures.alleppeyMorning, 'ROUGH_SEA'))}
                    className="px-2.5 py-1.5 rounded-xl bg-[var(--risk-surface)] border border-[var(--risk-border)] text-[var(--risk)]"
                  >
                    ROUGH_SEA {demoResults.SEA ? `(${demoResults.SEA})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => void runDemoAction('CLEAR', () => api.evaluateWeather(DEMO_IDS.departures.munnarSunrise, 'CLEAR'))}
                    className="px-2.5 py-1.5 rounded-xl bg-[var(--go-surface)] border border-[var(--go-border)] text-[var(--go)]"
                  >
                    CLEAR {demoResults.CLEAR ? `(${demoResults.CLEAR})` : ''}
                  </button>
                  <button type="button" onClick={() => triggerScenario('MissingGuide', 'ADVANCE_CLOCK_MISSING_GUIDE')} className="px-2.5 py-1.5 rounded-xl bg-[var(--watch-surface)] border border-[var(--watch-border)] text-[var(--watch)]">
                    Missing Guide +25m {demoResults.MissingGuide ? `(${demoResults.MissingGuide})` : ''}
                  </button>
                  <button type="button" onClick={() => triggerScenario('LegacyCSV', 'RUN_LEGACY_CSV_SYNC')} className="px-2.5 py-1.5 rounded-xl bg-[var(--info-surface)] border border-[var(--info-border)] text-[var(--info)]">
                    Import Legacy CSV {demoResults.LegacyCSV ? `(${demoResults.LegacyCSV})` : ''}
                  </button>
                </div>
              </div>
            )}
          </aside>
        )}

        {/* In-App Arrival & Weather Cancellation Voice Call Preview Modal */}
        {incomingCall && (
          <IncomingCallModal
            open={Boolean(incomingCall)}
            mode={incomingCall.mode}
            tourTitle={incomingCall.tourTitle}
            stopName={incomingCall.stopName}
            etaMinutes={incomingCall.etaMinutes}
            callKind={incomingCall.callKind}
            cancellationReason={incomingCall.cancellationReason}
            maskedPhone={incomingCall.maskedPhone}
            language={incomingCall.language}
            transcript={incomingCall.transcript}
            busy={callRespondBusy}
            onRespond={async (choice) => {
              const isWx = incomingCall.callKind === 'WEATHER_CANCELLATION';
              setCallRespondBusy(true);
              try {
                await api.respondToVoiceCall(incomingCall.callId, choice);
                setIncomingCall(null);
                pushToast({
                  title: isWx
                    ? choice === 'COMING'
                      ? 'Cancellation Acknowledged'
                      : 'Rebooking Callback Requested'
                    : choice === 'COMING'
                      ? 'Confirmed Coming'
                      : 'Extra Time Requested',
                  body: isWx
                    ? choice === 'COMING'
                      ? 'Keypad 1 recorded — open booking pass to reschedule or refund in 1 tap.'
                      : 'Keypad 2 recorded — TideWatch support & admin notified to help you rebook.'
                    : choice === 'COMING'
                      ? 'Keypad 1 recorded — guide expects you at the jetty.'
                      : 'Keypad 2 recorded — guide & admin notified you need a bit more time.',
                  tone: 'success',
                });
              } finally {
                setCallRespondBusy(false);
              }
            }}
            onDismiss={async () => {
              await api.dismissIncomingCall();
              setIncomingCall(null);
              pushToast({
                title: 'Missed Arrival Call Logged',
                body: 'Check Notifications for the automated arrival script transcript.',
                tone: 'info',
              });
            }}
          />
        )}

        {/* Demo Sign-In Modal */}
        <Modal
          open={loginModal}
          title="Sign in to TideWatch"
          subtitle={`Mode: ${apiMode.toUpperCase()} — issues role-scoped session & redirects to your workspace`}
          onClose={() => {
            setLoginModal(false);
            setDemoPassword('');
          }}
        >
          <div className="space-y-3">
            {apiMode === 'real' && (
              <label className="block text-xs font-semibold text-[var(--text-secondary)] space-y-1.5">
                <span>Demo password</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  className="block w-full rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-raised)] text-[var(--text-primary)] p-3 text-sm"
                  value={demoPassword}
                  onChange={(event) => setDemoPassword(event.target.value)}
                />
              </label>
            )}
            <button
              type="button"
              onClick={() => void loginAs('tourist')}
              className="w-full p-4 rounded-2xl border border-[var(--go-border)] bg-[var(--go-surface)] hover:border-[var(--go)] text-left flex items-center justify-between ch-ease"
            >
              <div>
                <p className="text-sm font-extrabold text-[var(--text-primary)]">Tourist · Ananya Nair</p>
                <p className="text-xs text-[var(--text-secondary)]">Book tours, view QR pass, track pickup, 1-tap swap</p>
              </div>
              <StatusChip label="TOURIST" tone="emerald" />
            </button>

            <button
              type="button"
              onClick={() => void loginAs('guide')}
              className="w-full p-4 rounded-2xl border border-[var(--info-border)] bg-[var(--info-surface)] hover:border-[var(--info)] text-left flex items-center justify-between ch-ease"
            >
              <div>
                <p className="text-sm font-extrabold text-[var(--text-primary)]">Guide · Arjun Menon</p>
                <p className="text-xs text-[var(--text-secondary)]">Camera/manual QR check-in, manifest, arrival confirmation</p>
              </div>
              <StatusChip label="GUIDE" tone="sky" />
            </button>

            <button
              type="button"
              onClick={() => void loginAs('admin')}
              className="w-full p-4 rounded-2xl border border-[var(--accent)]/40 bg-[rgba(232,116,59,0.12)] hover:border-[var(--accent)] text-left flex items-center justify-between ch-ease"
            >
              <div>
                <p className="text-sm font-extrabold text-[var(--text-primary)]">Admin · Priya Varma</p>
                <p className="text-xs text-[var(--text-secondary)]">Demo Control Panel, Weather AI Ops, Alerts, Legacy CSV</p>
              </div>
              <StatusChip label="ADMIN" tone="amber" />
            </button>
          </div>
        </Modal>
    </div>
  );
};

export default App;
