import React, { Component, Suspense, lazy, useState } from 'react';
import { DEMO_CREDENTIALS, DEMO_IDS, type DemoScenario, type Role } from '@excursions/shared-types';
import { StatusBadge } from '@excursions/ui-kit';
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
        <div className="rounded-2xl border border-rose-300 bg-rose-50 p-6 text-sm text-rose-900">
          Remote MFE <strong>{this.props.name}</strong> is unreachable. Ensure all MFE preview servers are running.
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
    const data = (await res.json()) as { accessToken: string; user: { id: string; email: string; fullName: string; role: Role } };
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
    setDemoLog(`Running ${scenario}...`);
    const res = await fetch(`${bffUrl}/admin/demo/trigger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ scenario, departureId: DEMO_IDS.departures.alleppeyMorning }),
    });
    const text = await res.text();
    setDemoLog(`${scenario}: ${res.ok ? 'OK' : 'ERR'} ${text.slice(0, 140)}`);
    setRefreshNonce((n) => n + 1);
  };

  return (
    <div className="min-h-screen flex flex-col bg-stone-50">
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center font-black">
              KE
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-900 leading-tight">Kerala Excursions</h1>
              <p className="text-[11px] text-slate-500">Boat Tours · Hikes · Walks (MFE Platform)</p>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTab('search')}
              className={`px-3 py-1.5 rounded-lg ${tab === 'search' ? 'bg-emerald-700 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
            >
              Tours &amp; QR Pass
            </button>
            <button
              type="button"
              onClick={() => setTab('pickup')}
              className={`px-3 py-1.5 rounded-lg ${tab === 'pickup' ? 'bg-emerald-700 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
            >
              Live Pickup Map
            </button>
            <button
              type="button"
              onClick={() => setTab('guide')}
              className={`px-3 py-1.5 rounded-lg ${tab === 'guide' ? 'bg-emerald-700 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
            >
              Guide Check-In
            </button>
            {user?.role === 'ADMIN' && (
              <>
                <button
                  type="button"
                  onClick={() => setTab('weather')}
                  className={`px-3 py-1.5 rounded-lg ${tab === 'weather' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                >
                  Weather AI Ops
                </button>
                <button
                  type="button"
                  onClick={() => setTab('alerts')}
                  className={`px-3 py-1.5 rounded-lg ${tab === 'alerts' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                >
                  Alerts &amp; Audit
                </button>
                <button
                  type="button"
                  onClick={() => setTab('legacy')}
                  className={`px-3 py-1.5 rounded-lg ${tab === 'legacy' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                >
                  Legacy CSV
                </button>
              </>
            )}
          </nav>

          <div className="flex items-center gap-2">
            {user ? (
              <>
                <StatusBadge label={`${user.fullName} (${user.role})`} tone="emerald" />
                <button type="button" onClick={logout} className="text-xs text-slate-600 hover:underline">
                  Logout
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setLoginModal(true)}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-bold"
              >
                Demo Sign In
              </button>
            )}
          </div>
        </div>

        {/* Admin-Only Demo Control Panel */}
        {user?.role === 'ADMIN' && (
          <div data-testid="demo-control-panel" className="bg-slate-900 text-white px-4 py-2 border-t border-slate-700">
            <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-amber-300 uppercase tracking-wider">Demo Control Panel</span>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => void triggerDemo('RESET_DEMO')} className="px-2.5 py-1 rounded bg-slate-700 hover:bg-slate-600">
                  Reset Demo
                </button>
                <button type="button" onClick={() => void triggerDemo('START_PICKUP_BUS')} className="px-2.5 py-1 rounded bg-teal-700 hover:bg-teal-600">
                  Start Live Bus (3s)
                </button>
                <button type="button" onClick={() => void triggerDemo('MARK_PICKUP_ARRIVED')} className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-600">
                  Bus Arrived
                </button>
                <button type="button" onClick={() => void triggerDemo('INJECT_ALLEPPEY_RAIN')} className="px-2.5 py-1 rounded bg-rose-700 hover:bg-rose-600">
                  Inject Alleppey Rain (AI)
                </button>
                <button type="button" onClick={() => void triggerDemo('ADVANCE_CLOCK_MISSING_GUIDE')} className="px-2.5 py-1 rounded bg-amber-700 hover:bg-amber-600">
                  +25m Clock (Missing Guide)
                </button>
                <button type="button" onClick={() => void triggerDemo('RUN_LEGACY_CSV_SYNC')} className="px-2.5 py-1 rounded bg-indigo-700 hover:bg-indigo-600">
                  Java Legacy CSV Sync
                </button>
              </div>
              {demoLog && <span className="text-[11px] text-emerald-300 font-mono truncate max-w-xs">{demoLog}</span>}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-6">
        {tab === 'search' && (
          <MfeBoundary name="mfe-tour-search">
            <Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading Tour Search MFE...</div>}>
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
            <Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading Live Pickup MFE...</div>}>
              <LivePickupMfe bffUrl={bffUrl} departureId={pickupDepId} refreshNonce={refreshNonce} />
            </Suspense>
          </MfeBoundary>
        )}
        {tab === 'guide' && (
          <MfeBoundary name="mfe-guide-checkin">
            <Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading Guide Check-In MFE...</div>}>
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

      {loginModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-bold text-slate-900">Sign in (Seeded Demo Accounts)</h2>
              <button type="button" onClick={() => setLoginModal(false)} className="text-sm text-slate-500">
                Close
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Authenticates against BFF <code>/api/v1/auth/login</code> and issues a signed server-side JWT.
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void loginAs('tourist')}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-700 text-white text-sm font-bold"
              >
                Sign in as Tourist (Ananya Nair)
              </button>
              <button
                type="button"
                onClick={() => void loginAs('guide')}
                className="w-full py-2.5 px-4 rounded-xl bg-teal-700 text-white text-sm font-bold"
              >
                Sign in as Guide (Arjun Menon)
              </button>
              <button
                type="button"
                onClick={() => void loginAs('admin')}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 text-white text-sm font-bold"
              >
                Sign in as Admin (Priya Varma — Ops &amp; Demo Panel)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
