import React, { Component, Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { DEMO_CREDENTIALS, DEMO_IDS, type BookingResponse, type DemoScenario, type Role } from '@excursions/shared-types';
import {
  Button,
  Icon,
  Modal,
  QRTicket,
  SimulationBadge,
  StatusChip,
  ToastStack,
  type ToastItem,
  createApiClient,
  getApiMode,
  useAppEvent,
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
      <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center space-y-4 max-w-lg mx-auto shadow-sm">
        <h2 className="text-xl font-extrabold text-slate-900">Sign In Required</h2>
        <p className="text-sm text-slate-600">Authenticate to access this workspace.</p>
        <Button onClick={onRequireLogin}>Sign In</Button>
      </div>
    );
  }
  if (!allowed.includes(userRole)) {
    return (
      <div
        data-testid="rbac-forbidden"
        role="alert"
        className="rounded-3xl bg-rose-50 border-2 border-rose-300 p-8 text-center space-y-3 max-w-lg mx-auto"
      >
        <StatusChip label="403 FORBIDDEN — ROLE GUARD" tone="rose" />
        <h2 className="text-xl font-extrabold text-rose-950">Access Restricted</h2>
        <p className="text-sm text-rose-900">
          Your signed-in role (<strong>{userRole}</strong>) cannot open this route. Server RBAC also enforces this boundary on all API calls.
        </p>
      </div>
    );
  }
  return <>{children}</>;
};

const PickupRouteWrapper: React.FC<{
  bffUrl: string;
  defaultDepId: string;
  refreshNonce: number;
}> = ({ bffUrl, defaultDepId, refreshNonce }) => {
  const { departureId } = useParams();
  return <LivePickupMfe bffUrl={bffUrl} departureId={departureId ?? defaultDepId} refreshNonce={refreshNonce} />;
};

export const App: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const bffUrl = import.meta.env.VITE_BFF_URL ?? 'http://localhost:3000/api/v1';
  const apiMode = getApiMode();

  const [pickupDepId, setPickupDepId] = useState<string>(DEMO_IDS.departures.alleppeyMorning);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('ke_token'));
  const [user, setUser] = useState<{ id: string; email: string; fullName: string; role: Role } | null>(() => {
    const raw = localStorage.getItem('ke_user');
    return raw ? JSON.parse(raw) : null;
  });
  const [loginModal, setLoginModal] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [demoOpen, setDemoOpen] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [demoResults, setDemoResults] = useState<Record<string, string>>({});
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  const api = useMemo(() => createApiClient(bffUrl, token), [bffUrl, token]);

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
    if (!token) return;
    void api.listNotifications().then(setNotifications).catch(() => undefined);
  }, [api, token, refreshNonce]);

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
      const data = await api.login(creds.email, creds.password);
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

  const isRoute = (prefix: string) => location.pathname.startsWith(prefix);

  const navBtn = (active: boolean, dark = false) =>
    `px-2.5 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
      active
        ? dark
          ? 'bg-slate-900 text-white shadow-sm'
          : 'bg-emerald-800 text-white shadow-sm'
        : 'text-slate-700 hover:bg-stone-100 hover:text-slate-900'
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
    <div className="min-h-screen flex flex-col bg-[#FAF8F5]">
      <ToastStack items={toasts} onDismiss={(id) => setToasts((p) => p.filter((x) => x.id !== id))} />

      {!isOnline && (
        <div
          role="status"
          className="bg-amber-900 text-amber-50 px-4 py-2 text-xs font-bold flex items-center justify-center gap-2"
        >
          <Icon name="wifiOff" className="w-4 h-4" />
          Offline Mode — Displaying PWA cached app shell &amp; saved QR passes
        </div>
      )}

      {/* Desktop Top Header */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate('/tours')}
            className="flex items-center gap-3 text-left shrink-0"
          >
            <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-[#0B3B36] to-[#0D9488] text-white flex items-center justify-center shadow-md">
              <Icon name="compass" className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-900 tracking-tight leading-none">
                Malabar &amp; Backwaters
              </h1>
              <p className="text-[11px] font-medium text-slate-600 mt-1">
                Kerala Tours · {apiMode === 'mock' ? 'MOCK MODE' : 'LIVE BFF'}
              </p>
            </div>
          </button>

          {/* Desktop Navigation */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1 bg-stone-100/80 p-1 rounded-2xl border border-slate-200/70">
            <button type="button" onClick={() => navigate('/tours')} className={navBtn(isRoute('/tours') || location.pathname === '/')}>
              Explore Tours
            </button>
            <button type="button" onClick={() => navigate('/pickup')} className={navBtn(isRoute('/pickup'))}>
              Live Pickup
            </button>
            <button type="button" onClick={() => navigate('/guide')} className={navBtn(isRoute('/guide'))}>
              Guide Gate
            </button>
            <button type="button" onClick={() => navigate('/account')} className={navBtn(isRoute('/account'))}>
              Passes
            </button>
            {user?.role === 'ADMIN' && (
              <>
                <span className="w-px h-4 bg-slate-300 mx-0.5" />
                <button type="button" onClick={() => navigate('/admin/weather')} className={navBtn(isRoute('/admin/weather'), true)}>
                  Weather AI
                </button>
                <button type="button" onClick={() => navigate('/admin/alerts')} className={navBtn(isRoute('/admin/alerts'), true)}>
                  Alerts
                </button>
                <button type="button" onClick={() => navigate('/admin/legacy')} className={navBtn(isRoute('/admin/legacy'), true)}>
                  Legacy CSV
                </button>
              </>
            )}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {apiMode === 'mock' && (
              <span className="hidden sm:inline-flex">
                <SimulationBadge mode="SIMULATION" label="SIMULATION API" />
              </span>
            )}
            <div className="relative">
              <button
                type="button"
                aria-label={notifications.length > 0 ? `Notifications (${notifications.length} unread)` : 'Notifications'}
                onClick={() => setNotifOpen((o) => !o)}
                className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-stone-50 text-slate-700"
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
                <span className="hidden sm:inline-flex">
                  <StatusChip label={`${user.fullName} · ${user.role}`} tone="emerald" />
                </span>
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
                  <LivePickupMfe bffUrl={bffUrl} departureId={pickupDepId} refreshNonce={refreshNonce} />
                </Suspense>
              </MfeBoundary>
            }
          />
          <Route
            path="/pickup/:departureId"
            element={
              <MfeBoundary name="mfe-live-pickup">
                <Suspense fallback={<div className="p-8 text-center text-sm text-slate-600">Loading Live Pickup MFE...</div>}>
                  <PickupRouteWrapper bffUrl={bffUrl} defaultDepId={pickupDepId} refreshNonce={refreshNonce} />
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
                <div className="rounded-3xl bg-white border border-slate-200 p-6 shadow-sm space-y-2">
                  <h2 className="text-xl font-extrabold text-slate-900">Account &amp; Offline PWA Settings</h2>
                  <p className="text-xs text-slate-600">
                    API Mode: <strong>{apiMode.toUpperCase()}</strong> · Status:{' '}
                    <strong>{isOnline ? 'Online' : 'Offline'}</strong>
                  </p>
                  <p className="text-xs text-slate-600">
                    Active Session: {user ? `${user.fullName} (${user.email}, role=${user.role})` : 'Guest (not signed in)'}
                  </p>
                </div>
                <div className="space-y-3">
                  <h3 className="text-lg font-extrabold text-slate-900">Offline-Cached QR Passes</h3>
                  {offlineBookings.filter((b) => b.ticket && b.status === 'CONFIRMED').length === 0 ? (
                    <p className="text-sm text-slate-600">Book a tour to cache your QR pass offline.</p>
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
          <Route path="*" element={<Navigate to="/tours" replace />} />
        </Routes>
      </main>

      {/* Mobile Bottom Navigation (390px viewport) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-2 py-2"
      >
        <div className="flex items-center justify-around text-[11px] font-bold">
          <button type="button" onClick={() => navigate('/tours')} className="flex flex-col items-center gap-0.5 text-emerald-900">
            <Icon name="compass" className="w-5 h-5" />
            <span>Tours</span>
          </button>
          <button type="button" onClick={() => navigate('/pickup')} className="flex flex-col items-center gap-0.5 text-slate-700">
            <Icon name="bus" className="w-5 h-5" />
            <span>Pickup</span>
          </button>
          <button type="button" onClick={() => navigate('/guide')} className="flex flex-col items-center gap-0.5 text-slate-700">
            <Icon name="qr" className="w-5 h-5" />
            <span>Guide</span>
          </button>
          <button type="button" onClick={() => navigate('/account')} className="flex flex-col items-center gap-0.5 text-slate-700">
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
              <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                <button type="button" onClick={() => triggerScenario('Reset', 'RESET_DEMO')} className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700">
                  Reset {demoResults.Reset ? `(${demoResults.Reset})` : ''}
                </button>
                <button type="button" onClick={() => triggerScenario('GPS', 'START_PICKUP_BUS')} className="px-2.5 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-600">
                  Start GPS {demoResults.GPS ? `(${demoResults.GPS})` : ''}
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

      {/* Demo Sign-In Modal */}
      <Modal
        open={loginModal}
        title="Sign in to Kerala Excursions"
        subtitle={`Mode: ${apiMode.toUpperCase()} — issues role-scoped session & redirects to your workspace`}
        onClose={() => setLoginModal(false)}
      >
        <div className="space-y-2.5">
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
