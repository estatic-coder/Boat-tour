import React, { Component, Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { DEMO_CREDENTIALS, DEMO_IDS, type BookingResponse, type DemoScenario, type LanguageCode, type Role } from '@excursions/shared-types';
import {
  Button,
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
  useAppEvent,
  validateE164Phone,
} from '@excursions/ui-kit';
import { AdminOpsViews } from './AdminOpsViews';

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
        <div className="rounded-3xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900">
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
      <div className="rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-soft)] p-10 text-center space-y-4 max-w-lg mx-auto shadow-[var(--shadow-soft)]">
        <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">Sign In Required</h2>
        <p className="text-sm text-[var(--text-muted)]">Authenticate to access this workspace.</p>
        <Button onClick={onRequireLogin}>Sign In</Button>
      </div>
    );
  }
  if (!allowed.includes(userRole)) {
    return (
      <div
        data-testid="rbac-forbidden"
        role="alert"
        className="rounded-3xl bg-[var(--danger-surface)] border-2 border-[var(--danger-graphic)] p-8 text-center space-y-3 max-w-lg mx-auto"
      >
        <StatusChip label="403 FORBIDDEN — ROLE GUARD" tone="rose" />
        <h2 className="font-display text-xl font-bold text-[var(--danger-ink-on-surface)]">Access Restricted</h2>
        <p className="text-sm text-[var(--danger-ink-on-surface)]">
          Your signed-in role (<strong>{userRole}</strong>) cannot open this route. Server RBAC also enforces this boundary on all API calls.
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
        className="max-w-lg mx-auto rounded-3xl border-2 border-[var(--danger-graphic)] bg-[var(--danger-surface)] p-8 text-center space-y-3"
      >
        <StatusChip label="SHARE LINK EXPIRED" tone="rose" />
        <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">Live Pickup Share Link Expired</h2>
        <p className="text-sm text-[var(--danger-ink-on-surface)]">
          {expiredMsg ?? 'This temporary pickup link has expired or could not be found.'}
        </p>
        <Button size="sm" variant="outline" onClick={() => navigate('/tours')}>
          Explore Tours
        </Button>
      </div>
    );
  }
  return (
    <div
      data-testid="share-valid-card"
      className="max-w-xl mx-auto rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-soft)] p-6 shadow-[var(--shadow-soft)] space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatusChip label="READ-ONLY SHARED PICKUP · ZERO PII" tone="sky" />
        <StatusChip
          label={status.guideStatus}
          tone={status.guideStatus === 'ARRIVED' ? 'emerald' : status.guideStatus === 'EN_ROUTE' ? 'amber' : 'slate'}
        />
      </div>
      <h2 className="font-display text-2xl font-bold text-[var(--text-primary)]">{status.tourTitle}</h2>
      <p className="text-sm font-semibold text-[var(--lagoon-text)]">{status.statusLabel}</p>
      <div className="rounded-2xl bg-[var(--bg-surface-subtle)] border border-[var(--border-soft)] p-4 text-xs space-y-1.5">
        <p className="font-bold text-[var(--text-primary)]">Pickup Jetty: {status.pickupPoint.name}</p>
        <p className="font-mono text-[var(--text-muted)]">
          {status.pickupPoint.lat.toFixed(4)}, {status.pickupPoint.lng.toFixed(4)}
        </p>
        <p className="text-[var(--text-muted)]">
          Scheduled start: {new Date(status.startsAt).toLocaleString()} · Link expires{' '}
          {new Date(status.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </p>
      </div>
    </div>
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
  const bffUrl = import.meta.env.VITE_BFF_URL ?? 'http://localhost:3000/api/v1';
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
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    typeof window !== 'undefined' && localStorage.getItem('ke_theme') === 'dark' ? 'dark' : 'light',
  );
  const [isOnline, setIsOnline] = useState(true);

  const api = useMemo(() => createApiClient(bffUrl, token), [bffUrl, token]);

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
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('ke_theme', theme);
  }, [theme]);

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
      void api.getVoicePreferences(user.id).then((pref) => {
        setVoiceConsent(pref.voiceCallConsent);
        setVoiceLang(pref.preferredLanguage);
        if (pref.phoneE164 && pref.phoneE164.startsWith('+91')) {
          setVoiceCountry('+91');
          setVoicePhone(pref.phoneE164.slice(3));
        }
      }).catch(() => undefined);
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
      const data = apiMode === 'real'
        ? await api.login(roleKey + '@demo.test', demoPassword.trim() || creds.password)
        : await api.login(creds.email, creds.password);
      setDemoPassword('');
      setToken(data.accessToken);
      setUser(data.user);
      localStorage.setItem('ke_token', data.accessToken);
      localStorage.setItem('ke_user', JSON.stringify(data.user));
      setLoginModal(false);
      // Role-aware redirects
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
    { label: 'Trigger Arrival Calls', run: () => api.triggerArrivalCalls(DEMO_IDS.departures.alleppeyMorning, '13131313-1313-4131-8131-131313131303'), route: '/admin/calls' },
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

  const navBtn = (active: boolean, dark = false) =>
    `min-h-[40px] px-2.5 py-1.5 rounded-xl text-xs font-bold ke-ease whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] ${
      active
        ? dark
          ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] shadow-sm'
          : 'bg-[var(--primary)] text-[var(--primary-ink)] shadow-sm'
        : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-card)]'
    }`;

  const offlineBookings: BookingResponse[] = useMemo(() => {
    try {
      const raw = localStorage.getItem('ke_offline_bookings');
      return raw ? (JSON.parse(raw) as BookingResponse[]) : [];
    } catch {
      return [];
    }
  }, [refreshNonce, location.pathname]);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <ToastStack items={toasts} onDismiss={(id) => setToasts((p) => p.filter((x) => x.id !== id))} />

      {!isOnline && (
        <div
          role="status"
          className="bg-[var(--watch-fill)] text-[var(--watch-ink)] px-4 py-2 text-xs font-bold flex items-center justify-center gap-2"
        >
          <Icon name="wifiOff" className="w-4 h-4" />
          Offline Mode — Displaying PWA cached app shell &amp; saved QR passes
        </div>
      )}

      {installPromptEvent && !installDismissed && (
        <div className="bg-[var(--primary)] text-[var(--primary-ink)] px-4 py-2 text-xs font-bold flex flex-wrap items-center justify-center gap-3">
          <span>Install Kerala Excursions for offline QR tickets &amp; instant pickup updates.</span>
          <Button size="sm" variant="accent" onClick={() => void triggerPwaInstall()}>
            Install App
          </Button>
          <button type="button" onClick={() => setInstallDismissed(true)} className="underline text-[11px]">
            Not now
          </button>
        </div>
      )}

      {/* Desktop Top Header */}
      <header className="sticky top-0 z-30 bg-[var(--bg-glass)] backdrop-blur-md border-b border-[var(--border-soft)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/tours')}
            className="flex items-center gap-2.5 text-left min-w-0 flex-1 md:flex-none md:shrink-0 min-h-[44px]"
          >
            <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-2xl bg-gradient-to-br from-[#0B4F5C] to-[#1B8A8F] text-white flex items-center justify-center shadow-md shrink-0">
              <Icon name="compass" className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)] tracking-tight leading-none truncate">
                Malabar &amp; Backwaters
              </h1>
              <p className="text-[10px] sm:text-[11px] font-medium text-[var(--text-muted)] mt-1 truncate">
                Kerala Tours · {apiMode === 'mock' ? 'MOCK MODE' : 'LIVE BFF'}
              </p>
            </div>
          </button>

          {/* Desktop Navigation — wrapper isolates max-md:hidden from MFE CSS .flex cascades */}
          <div className="max-md:hidden">
            <nav aria-label="Primary navigation" className="flex items-center gap-0.5 bg-[var(--bg-surface-warm)] p-1 rounded-2xl border border-[var(--border-soft)]">
              <button type="button" onClick={() => navigate('/tours')} className={navBtn(isRoute('/tours') || location.pathname === '/')}>
                Tours
              </button>
              <button type="button" onClick={() => navigate('/pickup')} className={navBtn(isRoute('/pickup'))}>
                Live Pickup
              </button>
              <button type="button" onClick={() => navigate('/guide')} className={navBtn(isRoute('/guide'))}>
                Guide
              </button>
              <button type="button" onClick={() => navigate('/account')} className={navBtn(isRoute('/account'))}>
                Passes
              </button>
              {user?.role === 'ADMIN' && (
                <>
                  <span className="w-px h-4 bg-[var(--border-strong)] mx-0.5" />
                  <button type="button" onClick={() => navigate('/admin/weather')} className={navBtn(isRoute('/admin/weather'), true)}>
                    Weather AI
                  </button>
                  <button type="button" onClick={() => navigate('/admin/alerts')} className={navBtn(isRoute('/admin/alerts'), true)}>
                    Alerts
                  </button>
                  <button type="button" onClick={() => navigate('/admin/calls')} className={navBtn(isRoute('/admin/calls'), true)}>
                    Calls
                  </button>
                  <button type="button" onClick={() => navigate('/admin/legacy')} className={navBtn(isRoute('/admin/legacy'), true)}>
                    Legacy CSV
                  </button>
                </>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface-card)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-warm)] ke-ease"
            >
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} className="w-4 h-4" />
            </button>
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
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface-card)] hover:bg-[var(--bg-surface-warm)] text-[var(--text-primary)]"
              >
                <Icon name="bell" className="w-4 h-4" />
              </button>
              {notifications.length > 0 && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-700 text-white text-[10px] font-bold flex items-center justify-center"
                >
                  {notifications.length}
                </span>
              )}
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl bg-white border border-slate-200 shadow-2xl p-4 z-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-extrabold text-slate-900">Notifications</p>
                    <button type="button" onClick={() => setNotifOpen(false)} className="text-xs text-slate-500">
                      Close
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-slate-600">No notifications yet.</p>
                  ) : (
                    notifications.slice(0, 5).map((n, i) => (
                      <div key={n.id ?? i} className="rounded-xl bg-stone-50 border border-slate-200 p-2.5 text-xs">
                        <p className="font-bold text-slate-900">{n.title}</p>
                        <p className="text-slate-600 mt-0.5">{n.body}</p>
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
                <Button variant="outline" size="sm" onClick={logout}>
                  Sign out
                </Button>
              </div>
            ) : (
              <Button size="sm" onClick={() => setLoginModal(true)}>
                <Icon name="user" className="w-3.5 h-3.5" />
                Demo Sign In
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* Main Route Outlet */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 pb-32 md:pb-28">
        <Routes>
          <Route path="/bookings/:bookingId/reschedule" element={<Navigate to="/tours" replace />} />
          <Route path="/" element={<Navigate to="/tours" replace />} />
          <Route
            path="/tours"
            element={
              <MfeBoundary name="mfe-tour-search">
                <Suspense fallback={<div className="p-8 text-center text-sm text-slate-600">Loading Tour Search MFE...</div>}>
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
                <Suspense fallback={<div className="p-8 text-center text-sm text-slate-600">Loading Live Pickup MFE...</div>}>
                  <LivePickupMfe token={token} bffUrl={bffUrl} departureId={pickupDepId} refreshNonce={refreshNonce} />
                </Suspense>
              </MfeBoundary>
            }
          />
          <Route
            path="/pickup/:departureId"
            element={
              <MfeBoundary name="mfe-live-pickup">
                <Suspense fallback={<div className="p-8 text-center text-sm text-slate-600">Loading Live Pickup MFE...</div>}>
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
                  <Suspense fallback={<div className="p-8 text-center text-sm text-slate-600">Loading Guide Check-In MFE...</div>}>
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
                <div className="rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-soft)] p-6 shadow-[var(--shadow-soft)] space-y-2">
                  <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">Account &amp; Offline PWA Settings</h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    API Mode: <strong className="text-[var(--text-primary)]">{apiMode.toUpperCase()}</strong> · Status:{' '}
                    <strong className="text-[var(--text-primary)]">{isOnline ? 'Online' : 'Offline'}</strong>
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Active Session: {user ? `${user.fullName} (${user.email}, role=${user.role})` : 'Guest (not signed in)'}
                  </p>
                </div>

                {user && (
                  <div className="rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-soft)] p-6 shadow-[var(--shadow-soft)] space-y-3">
                    <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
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
                      <Button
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
                      </Button>
                      {voiceSaveMsg && (
                        <span data-testid="f11-account-voice-saved" className="text-xs font-bold text-[var(--go-ink-on-surface)]">
                          {voiceSaveMsg}
                        </span>
                      )}
                    </div>
                  </div>
                )}
                <div className="space-y-3">
                  <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">Offline-Cached QR Passes</h3>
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
      </main>

      {/* Mobile Bottom Navigation (390px viewport) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--bg-glass)] backdrop-blur-md border-t border-[var(--border-soft)] px-2 py-1.5"
      >
        <div className="flex items-center justify-around text-[11px] font-bold">
          <button
            type="button"
            onClick={() => navigate('/tours')}
            className={`min-h-[44px] min-w-[44px] px-3 flex flex-col items-center justify-center gap-0.5 rounded-xl ${
              isRoute('/tours') ? 'text-[var(--primary)]' : 'text-[var(--text-muted)]'
            }`}
          >
            <Icon name="compass" className="w-5 h-5" />
            <span>Tours</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/pickup')}
            className={`min-h-[44px] min-w-[44px] px-3 flex flex-col items-center justify-center gap-0.5 rounded-xl ${
              isRoute('/pickup') ? 'text-[var(--primary)]' : 'text-[var(--text-muted)]'
            }`}
          >
            <Icon name="bus" className="w-5 h-5" />
            <span>Pickup</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/guide')}
            className={`min-h-[44px] min-w-[44px] px-3 flex flex-col items-center justify-center gap-0.5 rounded-xl ${
              isRoute('/guide') ? 'text-[var(--primary)]' : 'text-[var(--text-muted)]'
            }`}
          >
            <Icon name="qr" className="w-5 h-5" />
            <span>Guide</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/account')}
            className={`min-h-[44px] min-w-[44px] px-3 flex flex-col items-center justify-center gap-0.5 rounded-xl ${
              isRoute('/account') ? 'text-[var(--primary)]' : 'text-[var(--text-muted)]'
            }`}
          >
            <Icon name="user" className="w-5 h-5" />
            <span>Passes</span>
          </button>
        </div>
      </nav>

      {/* Admin Demo Control Panel */}
      {user?.role === 'ADMIN' && (
        <aside
          data-testid="demo-control-panel"
          className="fixed bottom-16 md:bottom-4 right-4 max-w-[calc(100vw-2rem)] sm:max-w-xl z-40 rounded-3xl bg-slate-950/95 backdrop-blur-md text-white border border-slate-700/80 shadow-2xl overflow-hidden"
        >
          <div className="px-4 py-2.5 flex items-center justify-between gap-3 border-b border-slate-800">
            <div className="flex items-center gap-2 text-xs font-extrabold text-amber-300 uppercase tracking-wider">
              <Icon name="sparkles" className="w-3.5 h-3.5" />
              <span>Demo Control Panel</span>
            </div>
            <button
              type="button"
              onClick={() => setDemoOpen((o) => !o)}
              className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
            >
              {demoOpen ? 'Minimize' : 'Expand'}
            </button>
          </div>
          {demoOpen && (
            <div className="p-3.5 space-y-2.5">
              {/* Demo Story Progress Stepper */}
              <div className="rounded-2xl bg-slate-900 border border-slate-700/80 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-[#F2A93B]">
                    Story Progress ({storyStep}/{STORY_STEPS.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleNextStoryStep()}
                    className="px-3 py-1 rounded-xl bg-[#F2A93B] hover:opacity-90 text-[#12202B] font-extrabold"
                  >
                    Next story step →
                  </button>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#F2A93B] ke-ease"
                    style={{ width: `${Math.round((storyStep / STORY_STEPS.length) * 100)}%` }}
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                <button type="button" onClick={() => triggerScenario('Reset', 'RESET_DEMO')} className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700">
                  Reset {demoResults.Reset ? `(${demoResults.Reset})` : ''}
                </button>
                <button type="button" onClick={() => triggerScenario('GPS', 'START_PICKUP_BUS')} className="px-2.5 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-600">
                  Start GPS {demoResults.GPS ? `(${demoResults.GPS})` : ''}
                </button>
                <div className="inline-flex items-center gap-1 rounded-xl bg-teal-900/80 border border-teal-600 px-1.5 py-1">
                  <button
                    type="button"
                    onClick={() => void runDemoAction('Sail', () => api.startSail(DEMO_IDS.departures.alleppeyMorning, sailSpeed))}
                    className="px-2 py-0.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white"
                  >
                    Start boat sail {demoResults.Sail ? `(${demoResults.Sail})` : ''}
                  </button>
                  <select
                    aria-label="Boat sail speed"
                    value={sailSpeed}
                    onChange={(e) => setSailSpeed(Number(e.target.value) as 1 | 5 | 10)}
                    className="bg-slate-900 text-amber-300 rounded px-1 py-0.5 text-[10px]"
                  >
                    <option value={1}>1x</option>
                    <option value={5}>5x</option>
                    <option value={10}>10x</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => void runDemoAction('ArrivalCalls', () => api.triggerArrivalCalls(DEMO_IDS.departures.alleppeyMorning, '13131313-1313-4131-8131-131313131303'))}
                  className="px-2.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white"
                >
                  Trigger arrival calls {demoResults.ArrivalCalls ? `(${demoResults.ArrivalCalls})` : ''}
                </button>
                <button type="button" onClick={() => triggerScenario('Arrived', 'MARK_PICKUP_ARRIVED')} className="px-2.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600">
                  Mark Arrived {demoResults.Arrived ? `(${demoResults.Arrived})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => void runDemoAction('RAIN', () => api.evaluateWeather(DEMO_IDS.departures.alleppeyMorning, 'RAIN'))}
                  className="px-2.5 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-600"
                >
                  Inject RAIN {demoResults.RAIN ? `(${demoResults.RAIN})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => void runDemoAction('WIND', () => api.evaluateWeather(DEMO_IDS.departures.alleppeyMorning, 'HIGH_WIND'))}
                  className="px-2.5 py-1.5 rounded-xl bg-rose-800 hover:bg-rose-700"
                >
                  HIGH_WIND {demoResults.WIND ? `(${demoResults.WIND})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => void runDemoAction('SEA', () => api.evaluateWeather(DEMO_IDS.departures.alleppeyMorning, 'ROUGH_SEA'))}
                  className="px-2.5 py-1.5 rounded-xl bg-rose-900 hover:bg-rose-800"
                >
                  ROUGH_SEA {demoResults.SEA ? `(${demoResults.SEA})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => void runDemoAction('CLEAR', () => api.evaluateWeather(DEMO_IDS.departures.munnarSunrise, 'CLEAR'))}
                  className="px-2.5 py-1.5 rounded-xl bg-sky-700 hover:bg-sky-600"
                >
                  CLEAR {demoResults.CLEAR ? `(${demoResults.CLEAR})` : ''}
                </button>
                <button type="button" onClick={() => triggerScenario('MissingGuide', 'ADVANCE_CLOCK_MISSING_GUIDE')} className="px-2.5 py-1.5 rounded-xl bg-amber-300 text-slate-950 hover:bg-amber-200">
                  Missing Guide +25m {demoResults.MissingGuide ? `(${demoResults.MissingGuide})` : ''}
                </button>
                <button type="button" onClick={() => triggerScenario('LegacyCSV', 'RUN_LEGACY_CSV_SYNC')} className="px-2.5 py-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-600">
                  Import Legacy CSV {demoResults.LegacyCSV ? `(${demoResults.LegacyCSV})` : ''}
                </button>
              </div>
            </div>
          )}
        </aside>
      )}

      {/* In-App Arrival Voice Call Preview Modal (F11 SIMULATION / LIVE) */}
      {incomingCall && (
        <IncomingCallModal
          open={Boolean(incomingCall)}
          mode={incomingCall.mode}
          tourTitle={incomingCall.tourTitle}
          stopName={incomingCall.stopName}
          etaMinutes={incomingCall.etaMinutes}
          maskedPhone={incomingCall.maskedPhone}
          language={incomingCall.language}
          transcript={incomingCall.transcript}
          busy={callRespondBusy}
          onRespond={async (choice) => {
            setCallRespondBusy(true);
            try {
              await api.respondToVoiceCall(incomingCall.callId, choice);
              setIncomingCall(null);
              pushToast({
                title: choice === 'COMING' ? 'Confirmed Coming' : 'Extra Time Requested',
                body:
                  choice === 'COMING'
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
        title="Sign in to Kerala Excursions"
        subtitle={`Mode: ${apiMode.toUpperCase()} — issues role-scoped session & redirects to your workspace`}
        onClose={() => { setLoginModal(false); setDemoPassword(''); }}
      >
        <div className="space-y-2.5">
          {apiMode === 'real' && <label className="block text-sm font-medium">Demo password
            <input type="password" autoComplete="current-password" className="block w-full rounded-xl border p-3"
              value={demoPassword} onChange={event => setDemoPassword(event.target.value)} />
          </label>}
          <button
            type="button"
            onClick={() => void loginAs('tourist')}
            className="w-full p-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/70 text-left flex items-center justify-between transition"
          >
            <div>
              <p className="text-sm font-extrabold text-emerald-950">Tourist · Ananya Nair</p>
              <p className="text-xs text-emerald-800">Book tours, view QR pass, track pickup, 1-tap swap</p>
            </div>
            <StatusChip label="TOURIST" tone="emerald" />
          </button>

          <button
            type="button"
            onClick={() => void loginAs('guide')}
            className="w-full p-4 rounded-2xl border border-sky-200 bg-sky-50/70 hover:bg-sky-100/70 text-left flex items-center justify-between transition"
          >
            <div>
              <p className="text-sm font-extrabold text-sky-950">Guide · Arjun Menon</p>
              <p className="text-xs text-sky-800">Camera/manual QR check-in, manifest, arrival confirmation</p>
            </div>
            <StatusChip label="GUIDE" tone="sky" />
          </button>

          <button
            type="button"
            onClick={() => void loginAs('admin')}
            className="w-full p-4 rounded-2xl border border-slate-800 bg-slate-900 hover:bg-slate-800 text-left flex items-center justify-between text-white transition"
          >
            <div>
              <p className="text-sm font-extrabold">Admin · Priya Varma</p>
              <p className="text-xs text-slate-300">Demo Control Panel, Weather AI Ops, Alerts, Legacy CSV</p>
            </div>
            <StatusChip label="ADMIN" tone="amber" />
          </button>
        </div>
      </Modal>
    </div>
  );
};

export default App;
