import React, { Component, Suspense, lazy, useState } from 'react';
import { DEMO_CREDENTIALS, DEMO_IDS, type DemoScenario, type Role } from '@excursions/shared-types';
import { Icon, StatusBadge } from '@excursions/ui-kit';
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
          Remote MFE <strong>{this.props.name}</strong> could not be reached. Ensure all MFE containers are running.
        </div>
      );
    }
    return this.props.children;
  }
}

type NavTab = 'search' | 'pickup' | 'guide' | 'weather' | 'alerts' | 'legacy';

export const App: React.FC = () => {
  const bffUrl = import.meta.env.VITE_BFF_URL ?? 'http://localhost:3000/api/v1';
  const [tab, setTab] = useState<NavTab>('search');
  const [pickupDepId, setPickupDepId] = useState<string>(DEMO_IDS.departures.alleppeyMorning);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('ke_token'));
  const [user, setUser] = useState<{ id: string; email: string; fullName: string; role: Role } | null>(() => {
    const raw = localStorage.getItem('ke_user');
    return raw ? JSON.parse(raw) : null;
  });
  const [loginModal, setLoginModal] = useState(false);
  const [demoOpen, setDemoOpen] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [demoLog, setDemoLog] = useState<string | null>(null);

  const loginAs = async (roleKey: 'tourist' | 'guide' | 'admin') => {
    const creds = DEMO_CREDENTIALS[roleKey];
    const res = await fetch(`${bffUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: creds.email, password: creds.password }),
    });
    if (!res.ok) {
      setDemoLog('Login failed — verify BFF is running.');
      return;
    }
    const data = (await res.json()) as {
      accessToken: string;
      user: { id: string; email: string; fullName: string; role: Role };
    };
    setToken(data.accessToken);
    setUser(data.user);
    localStorage.setItem('ke_token', data.accessToken);
    localStorage.setItem('ke_user', JSON.stringify(data.user));
    setLoginModal(false);
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    localStorage.removeItem('ke_token');
    localStorage.removeItem('ke_user');
    setTab('search');
  };

  const triggerDemo = async (scenario: DemoScenario) => {
    if (!token || user?.role !== 'ADMIN') return;
    setDemoLog(`Executing ${scenario}...`);
    const res = await fetch(`${bffUrl}/admin/demo/trigger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ scenario, departureId: DEMO_IDS.departures.alleppeyMorning }),
    });
    const text = await res.text();
    setDemoLog(`${scenario} → ${res.ok ? 'OK' : 'ERR'} ${text.slice(0, 90)}`);
    setRefreshNonce((n) => n + 1);
  };

  const navButtonClass = (active: boolean, dark = false) =>
    `px-3.5 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${
      active
        ? dark
          ? 'bg-slate-900 text-white shadow-sm'
          : 'bg-emerald-800 text-white shadow-sm'
        : 'text-slate-600 hover:bg-stone-100 hover:text-slate-900'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5]">
      {/* Translucent Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setTab('search')}
            className="flex items-center gap-3 text-left"
          >
            <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-[#0B3B36] to-[#0D9488] text-white flex items-center justify-center shadow-md shadow-emerald-950/15">
              <Icon name="compass" className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-900 tracking-tight leading-none">
                Malabar &amp; Backwaters
              </h1>
              <p className="text-[11px] font-medium text-slate-500 mt-1">
                Verified Kerala Excursions · Live Pickup · Weather AI
              </p>
            </div>
          </button>

          <nav className="flex items-center gap-1 overflow-x-auto bg-stone-100/80 p-1 rounded-2xl border border-slate-200/70">
            <button type="button" onClick={() => setTab('search')} className={navButtonClass(tab === 'search')}>
              Explore Tours
            </button>
            <button type="button" onClick={() => setTab('pickup')} className={navButtonClass(tab === 'pickup')}>
              Live Pickup
            </button>
            <button type="button" onClick={() => setTab('guide')} className={navButtonClass(tab === 'guide')}>
              Guide Gate
            </button>
            {user?.role === 'ADMIN' && (
              <>
                <span className="w-px h-4 bg-slate-300 mx-1" />
                <button type="button" onClick={() => setTab('weather')} className={navButtonClass(tab === 'weather', true)}>
                  Weather AI
                </button>
                <button type="button" onClick={() => setTab('alerts')} className={navButtonClass(tab === 'alerts', true)}>
                  Alerts &amp; Audit
                </button>
                <button type="button" onClick={() => setTab('legacy')} className={navButtonClass(tab === 'legacy', true)}>
                  Legacy CSV
                </button>
              </>
            )}
          </nav>

          <div className="flex items-center gap-2.5">
            {user ? (
              <>
                <StatusBadge label={`${user.fullName} · ${user.role}`} tone="emerald" />
                <button
                  type="button"
                  onClick={logout}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-600"
                >
                  Sign out
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setLoginModal(true)}
                className="px-4 py-2 rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold shadow-sm inline-flex items-center gap-2 transition"
              >
                <Icon name="user" className="w-3.5 h-3.5" />
                Demo Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-7 pb-28">
        {tab === 'search' && (
          <MfeBoundary name="mfe-tour-search">
            <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Loading Tour Search MFE...</div>}>
              <TourSearchMfe
                bffUrl={bffUrl}
                token={token}
                userRole={user?.role}
                refreshNonce={refreshNonce}
                onOpenPickup={(depId: string) => {
                  setPickupDepId(depId);
                  setTab('pickup');
                }}
                onRequireLogin={() => setLoginModal(true)}
              />
            </Suspense>
          </MfeBoundary>
        )}
        {tab === 'pickup' && (
          <MfeBoundary name="mfe-live-pickup">
            <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Loading Live Pickup MFE...</div>}>
              <LivePickupMfe bffUrl={bffUrl} departureId={pickupDepId} refreshNonce={refreshNonce} />
            </Suspense>
          </MfeBoundary>
        )}
        {tab === 'guide' && (
          <MfeBoundary name="mfe-guide-checkin">
            <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Loading Guide Check-In MFE...</div>}>
              <GuideCheckinMfe
                bffUrl={bffUrl}
                token={token}
                userRole={user?.role}
                refreshNonce={refreshNonce}
                onRequireLogin={() => setLoginModal(true)}
              />
            </Suspense>
          </MfeBoundary>
        )}
        {(tab === 'weather' || tab === 'alerts' || tab === 'legacy') && token && user?.role === 'ADMIN' && (
          <AdminOpsViews
            tab={tab}
            bffUrl={bffUrl}
            token={token}
            refreshNonce={refreshNonce}
            onDataChanged={() => setRefreshNonce((n) => n + 1)}
          />
        )}
      </main>

      {/* Floating Collapsible Admin Demo Control Dock */}
      {user?.role === 'ADMIN' && (
        <aside
          data-testid="demo-control-panel"
          className="fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-xl z-40 rounded-3xl bg-slate-950/95 backdrop-blur-md text-white border border-slate-700/80 shadow-2xl overflow-hidden"
        >
          <div className="px-4 py-2.5 flex items-center justify-between gap-3 border-b border-slate-800">
            <div className="flex items-center gap-2 text-xs font-extrabold text-amber-300 uppercase tracking-wider">
              <Icon name="sparkles" className="w-3.5 h-3.5" />
              <span>Admin Demo Control Dock</span>
            </div>
            <button
              type="button"
              onClick={() => setDemoOpen((o) => !o)}
              className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
            >
              {demoOpen ? 'Minimize' : 'Expand Triggers'}
            </button>
          </div>
          {demoOpen && (
            <div className="p-3.5 space-y-2.5">
              <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => void triggerDemo('RESET_DEMO')}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 transition"
                >
                  Reset Demo
                </button>
                <button
                  type="button"
                  onClick={() => void triggerDemo('START_PICKUP_BUS')}
                  className="px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-600 transition"
                >
                  Start Live Bus (3s)
                </button>
                <button
                  type="button"
                  onClick={() => void triggerDemo('MARK_PICKUP_ARRIVED')}
                  className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 transition"
                >
                  Bus Arrived
                </button>
                <button
                  type="button"
                  onClick={() => void triggerDemo('INJECT_ALLEPPEY_RAIN')}
                  className="px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-600 transition"
                >
                  Inject Alleppey Rain (AI)
                </button>
                <button
                  type="button"
                  onClick={() => void triggerDemo('ADVANCE_CLOCK_MISSING_GUIDE')}
                  className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 transition"
                >
                  +25m Clock (Missing Guide)
                </button>
                <button
                  type="button"
                  onClick={() => void triggerDemo('RUN_LEGACY_CSV_SYNC')}
                  className="px-3 py-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-600 transition"
                >
                  Java Legacy CSV Sync
                </button>
              </div>
              {demoLog && (
                <p className="text-[11px] font-mono text-emerald-300 bg-slate-900 rounded-xl px-3 py-1.5 truncate">
                  {demoLog}
                </p>
              )}
            </div>
          )}
        </aside>
      )}

      {/* Demo Persona Login Modal */}
      {loginModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-5">
            <div className="flex justify-between items-start">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">Sign in to Demo</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Issues a real server-signed JWT via <code>/api/v1/auth/login</code> with RBAC.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLoginModal(false)}
                className="px-3 py-1 rounded-xl bg-slate-100 text-xs font-bold text-slate-600"
              >
                Close
              </button>
            </div>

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
                <StatusBadge label="TOURIST" tone="emerald" />
              </button>

              <button
                type="button"
                onClick={() => void loginAs('guide')}
                className="w-full p-4 rounded-2xl border border-sky-200 bg-sky-50/70 hover:bg-sky-100/70 text-left flex items-center justify-between transition"
              >
                <div>
                  <p className="text-sm font-extrabold text-sky-950">Guide · Arjun Menon</p>
                  <p className="text-xs text-sky-800">Scan QR passes, manage manifest, confirm arrival</p>
                </div>
                <StatusBadge label="GUIDE" tone="sky" />
              </button>

              <button
                type="button"
                onClick={() => void loginAs('admin')}
                className="w-full p-4 rounded-2xl border border-slate-800 bg-slate-900 hover:bg-slate-800 text-left flex items-center justify-between text-white transition"
              >
                <div>
                  <p className="text-sm font-extrabold">Admin · Priya Varma</p>
                  <p className="text-xs text-slate-300">Demo Control Dock, Weather AI Ops, Alerts, Legacy CSV</p>
                </div>
                <StatusBadge label="ADMIN" tone="amber" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
