import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { DEMO_IDS, type PickupSnapshot } from '@excursions/shared-types';
import {
  Button,
  ErrorState,
  Icon,
  LoadingCard,
  MapFallback,
  SimulationBadge,
  StatusChip,
  Stepper,
  createApiClient,
  emitAppEvent,
} from '@excursions/ui-kit';

export interface LivePickupProps {
  bffUrl: string;
  departureId?: string;
  refreshNonce?: number;
}

const STATUS_LABELS: Record<
  PickupSnapshot['pickupStatus'],
  { label: string; tone: 'slate' | 'amber' | 'emerald'; pulse: boolean }
> = {
  NOT_STARTED: { label: 'NOT_STARTED', tone: 'slate', pulse: false },
  EN_ROUTE: { label: 'EN_ROUTE', tone: 'amber', pulse: true },
  ARRIVED: { label: 'ARRIVED', tone: 'emerald', pulse: true },
};

export const LivePickupApp: React.FC<LivePickupProps> = ({
  bffUrl,
  departureId: propDepId,
  refreshNonce = 0,
}) => {
  const api = useMemo(() => createApiClient(bffUrl), [bffUrl]);
  const [departureId, setDepartureId] = useState(propDepId || DEMO_IDS.departures.alleppeyMorning);
  const [snapshot, setSnapshot] = useState<PickupSnapshot | null>(null);
  const [tilesFailed, setTilesFailed] = useState(false);
  const [sseConnected, setSseConnected] = useState(true);
  const [connectionLost, setConnectionLost] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const busMarkerRef = useRef<L.CircleMarker | null>(null);
  const pickupMarkerRef = useRef<L.CircleMarker | null>(null);
  const animFrameRef = useRef<number | null>(null);

  useEffect(() => {
    if (propDepId) setDepartureId(propDepId);
  }, [propDepId]);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const loadSnapshot = async (depId: string) => {
    try {
      const data = await api.getPickup(depId);
      setSnapshot(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch pickup status');
    }
  };

  useEffect(() => {
    let active = true;
    void loadSnapshot(departureId);

    const unsub = api.subscribePickupStream(departureId, {
      onOpen: () => {
        if (!active) return;
        setSseConnected(true);
        setConnectionLost(false);
      },
      onSnapshot: (snap) => {
        if (!active) return;
        setSnapshot(snap);
        setSseConnected(true);
        setConnectionLost(false);
        if (snap.pickupStatus === 'ARRIVED' && snap.confirmedArrivalAt) {
          emitAppEvent('guide:arrived', { departureId: snap.departureId, arrivedAt: snap.confirmedArrivalAt });
        }
      },
      onError: () => {
        if (!active) return;
        setSseConnected(false);
        setConnectionLost(true);
      },
    });

    return () => {
      active = false;
      unsub();
    };
  }, [api, departureId, refreshNonce]);

  // Smooth marker animation between 3-second SSE updates
  useEffect(() => {
    if (!snapshot || tilesFailed || !mapContainerRef.current) return;

    if (!mapRef.current) {
      const map = L.map(mapContainerRef.current).setView(
        [snapshot.pickupPoint.lat, snapshot.pickupPoint.lng],
        14,
      );
      const tiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 18,
      });
      tiles.on('tileerror', () => setTilesFailed(true));
      tiles.addTo(map);
      mapRef.current = map;
    }

    const map = mapRef.current;
    if (snapshot.routeWaypoints.length > 1) {
      L.polyline(
        snapshot.routeWaypoints.map((w) => [w.lat, w.lng] as [number, number]),
        { color: '#0B3B36', dashArray: '6, 6', weight: 3.5 },
      ).addTo(map);
    }

    if (!pickupMarkerRef.current) {
      pickupMarkerRef.current = L.circleMarker([snapshot.pickupPoint.lat, snapshot.pickupPoint.lng], {
        radius: 11,
        color: '#065f46',
        weight: 3,
        fillColor: '#10b981',
        fillOpacity: 0.95,
      })
        .bindPopup(`<strong>Fixed Pickup Point</strong><br/>${snapshot.pickupPoint.label}`)
        .addTo(map);
    } else {
      pickupMarkerRef.current.setLatLng([snapshot.pickupPoint.lat, snapshot.pickupPoint.lng]);
    }

    if (snapshot.lastReportedLocation) {
      const { lat, lng, speedKmh, reportedAt } = snapshot.lastReportedLocation;
      if (!busMarkerRef.current) {
        busMarkerRef.current = L.circleMarker([lat, lng], {
          radius: 10,
          color: '#92400e',
          weight: 3,
          fillColor: '#f59e0b',
          fillOpacity: 1,
        })
          .bindPopup(`<strong>Pickup Shuttle (Simulated GPS)</strong><br/>${speedKmh} km/h @ ${new Date(reportedAt).toLocaleTimeString()}`)
          .addTo(map);
        map.panTo([lat, lng], { animate: true });
      } else {
        const startPos = busMarkerRef.current.getLatLng();
        const startTime = performance.now();
        const duration = 900;
        if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
        const step = (now: number) => {
          const t = Math.min(1, (now - startTime) / duration);
          const curLat = startPos.lat + (lat - startPos.lat) * t;
          const curLng = startPos.lng + (lng - startPos.lng) * t;
          busMarkerRef.current?.setLatLng([curLat, curLng]);
          if (t < 1) {
            animFrameRef.current = requestAnimationFrame(step);
          } else {
            map.panTo([lat, lng], { animate: true });
          }
        };
        animFrameRef.current = requestAnimationFrame(step);
      }
    }
  }, [snapshot, tilesFailed]);

  useEffect(() => {
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      mapRef.current?.remove();
      mapRef.current = null;
      busMarkerRef.current = null;
      pickupMarkerRef.current = null;
    };
  }, [departureId]);

  if (!snapshot && !error) return <LoadingCard label="Connecting to live Kerala GPS stream..." />;

  const statusMeta = snapshot ? STATUS_LABELS[snapshot.pickupStatus] : STATUS_LABELS.NOT_STARTED;
  const secondsAgo = snapshot?.lastReportedLocation
    ? Math.max(0, Math.floor((nowMs - new Date(snapshot.lastReportedLocation.reportedAt).getTime()) / 1000))
    : null;

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="rounded-3xl bg-white border border-slate-200/90 p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-center shrink-0">
            <Icon name="bus" className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] uppercase tracking-widest text-emerald-800 font-bold">
                Live Shuttle &amp; Guide Tracking
              </p>
              <SimulationBadge mode="SIMULATION" label="SIMULATED GPS STREAM" />
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 leading-tight mt-0.5">
              {snapshot?.pickupPoint.label ?? 'Kerala Pickup Point'}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Select departure to track"
            value={departureId}
            onChange={(e) => {
              setTilesFailed(false);
              setDepartureId(e.target.value);
            }}
            className="text-xs font-semibold rounded-xl border border-slate-300 px-3.5 py-2 bg-stone-50 text-slate-800"
          >
            <option value={DEMO_IDS.departures.alleppeyMorning}>Alleppey Boat (Morning)</option>
            <option value={DEMO_IDS.departures.alleppeyCoveredAlt}>Alleppey Boat (Afternoon)</option>
            <option value={DEMO_IDS.departures.munnarSunrise}>Munnar Tea Hike</option>
            <option value={DEMO_IDS.departures.trivandrumMissingGuide}>Trivandrum Heritage Walk</option>
          </select>
          <StatusChip label={statusMeta.label} tone={statusMeta.tone} pulse={statusMeta.pulse} />
          <StatusChip label={sseConnected ? 'SSE Live' : 'Reconnecting'} tone={sseConnected ? 'sky' : 'rose'} />
          <Button variant="outline" size="sm" onClick={() => setTilesFailed((v) => !v)}>
            {tilesFailed ? 'Show Map' : 'Simulate Tile Failure'}
          </Button>
        </div>
      </div>

      {/* Status Stepper */}
      {snapshot && (
        <div className="rounded-3xl bg-white border border-slate-200/90 p-5 shadow-sm">
          <Stepper
            activeKey={snapshot.pickupStatus}
            steps={[
              { key: 'NOT_STARTED', label: 'NOT_STARTED', caption: 'Waiting at depot' },
              { key: 'EN_ROUTE', label: 'EN_ROUTE', caption: '3s GPS updates active' },
              { key: 'ARRIVED', label: 'ARRIVED', caption: 'Confirmed at pickup point' },
            ]}
          />
        </div>
      )}

      {connectionLost && (
        <div
          role="alert"
          className="rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 text-xs font-bold text-amber-950 flex items-center justify-between gap-2"
        >
          <span>Connection lost — showing last known position. Retrying SSE stream automatically...</span>
          <Button size="sm" variant="outline" onClick={() => void loadSnapshot(departureId)}>
            Refresh Now
          </Button>
        </div>
      )}

      {error && <ErrorState message={error} onRetry={() => void loadSnapshot(departureId)} />}

      {/* Map-First Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8">
          {!tilesFailed ? (
            <div className="relative rounded-3xl border border-slate-200 shadow-md overflow-hidden bg-slate-100 h-[28rem]">
              <div ref={mapContainerRef} data-testid="leaflet-map" className="w-full h-full z-0" />
              {snapshot && (
                <div className="absolute bottom-4 left-4 right-4 sm:right-auto sm:min-w-[270px] z-[400] rounded-2xl bg-white/95 backdrop-blur-md border border-slate-200/80 p-3.5 shadow-lg flex items-center justify-between gap-4">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">Live ETA</p>
                    <p className="text-lg font-black text-slate-900">
                      {snapshot.pickupStatus === 'ARRIVED'
                        ? 'At Pickup Point'
                        : snapshot.etaMinutes !== null
                          ? `${snapshot.etaMinutes} mins away`
                          : 'Awaiting dispatch'}
                    </p>
                  </div>
                  <StatusChip label={statusMeta.label} tone={statusMeta.tone} pulse={statusMeta.pulse} />
                </div>
              )}
            </div>
          ) : (
            snapshot && <MapFallback snapshot={snapshot} />
          )}
        </div>

        {/* Distinct Telemetry States */}
        {snapshot && (
          <div className="lg:col-span-4 rounded-3xl bg-white border border-slate-200/90 p-5 shadow-sm flex flex-col justify-between space-y-4">
            <div className="space-y-3.5">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-600">
                Position Breakdown
              </h3>

              <div className="rounded-2xl bg-emerald-50/80 border border-emerald-200 p-4 space-y-1">
                <div className="flex items-center gap-2 text-emerald-900 text-xs font-extrabold uppercase">
                  <Icon name="pin" className="w-4 h-4" />
                  <span>Pickup Point (Fixed Pin)</span>
                </div>
                <p className="text-sm font-bold text-slate-900">{snapshot.pickupPoint.label}</p>
                <p className="text-xs font-mono text-slate-700">
                  {snapshot.pickupPoint.lat.toFixed(4)}, {snapshot.pickupPoint.lng.toFixed(4)}
                </p>
              </div>

              <div className="rounded-2xl bg-amber-50/80 border border-amber-200 p-4 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-amber-950 text-xs font-extrabold uppercase">
                    <Icon name="bus" className="w-4 h-4" />
                    Last Reported Location
                  </span>
                  {secondsAgo !== null && (
                    <span className="text-[11px] font-bold text-amber-900">{secondsAgo}s ago</span>
                  )}
                </div>
                {snapshot.lastReportedLocation ? (
                  <>
                    <p className="text-xs font-semibold text-slate-800">
                      Live simulated position · {snapshot.lastReportedLocation.speedKmh} km/h
                    </p>
                    <p className="text-xs font-mono text-slate-700">
                      {snapshot.lastReportedLocation.lat.toFixed(4)}, {snapshot.lastReportedLocation.lng.toFixed(4)}
                    </p>
                    <p className="text-[11px] text-amber-900">
                      Timestamp: {new Date(snapshot.lastReportedLocation.reportedAt).toLocaleTimeString()}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-slate-700">No GPS ping emitted yet (NOT_STARTED)</p>
                )}
              </div>

              <div
                className={`rounded-2xl border p-4 space-y-1 ${
                  snapshot.confirmedArrivalAt
                    ? 'bg-emerald-700 text-white border-emerald-800 shadow-md'
                    : 'bg-stone-50 text-slate-800 border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase">
                  <Icon name="check" className="w-4 h-4" />
                  <span>Confirmed Arrival</span>
                </div>
                {snapshot.confirmedArrivalAt ? (
                  <>
                    <p className="text-sm font-extrabold">Guide &amp; Shuttle Arrived</p>
                    <p className="text-xs text-emerald-100">
                      Confirmed at {new Date(snapshot.confirmedArrivalAt).toLocaleTimeString()}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-slate-600">Not confirmed at pickup point yet</p>
                )}
              </div>
            </div>

            <p className="text-[11px] text-slate-600 border-t border-slate-100 pt-3">
              Tiles fallback switches automatically on OSM error or via the toggle above.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default LivePickupApp;
