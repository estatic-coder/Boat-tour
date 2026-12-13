import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { DEMO_IDS, type PickupSnapshot } from '@excursions/shared-types';
import {
  BottomSheet,
  Button,
  ErrorState,
  Icon,
  LoadingCard,
  MapFallback,
  SimulationBadge,
  StatusChip,
  StatusStepper,
  createApiClient,
  emitAppEvent,
} from '@excursions/ui-kit';
import { computeOnDeviceWalkEstimate, type GeoPoint } from './pickup-assistant';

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
  const [guestLocation, setGuestLocation] = useState<GeoPoint | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [pickupSheetOpen, setPickupSheetOpen] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const busMarkerRef = useRef<L.CircleMarker | null>(null);
  const pickupMarkerRef = useRef<L.CircleMarker | null>(null);
  const guestMarkerRef = useRef<L.CircleMarker | null>(null);
  const walkLineRef = useRef<L.Polyline | null>(null);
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

    // F4 on-device walking path overlay (client memory only, never transmitted)
    walkLineRef.current?.remove();
    guestMarkerRef.current?.remove();
    if (guestLocation) {
      walkLineRef.current = L.polyline(
        [
          [guestLocation.lat, guestLocation.lng],
          [snapshot.pickupPoint.lat, snapshot.pickupPoint.lng],
        ],
        { color: '#1B8A8F', dashArray: '4, 8', weight: 3 },
      ).addTo(map);
      guestMarkerRef.current = L.circleMarker([guestLocation.lat, guestLocation.lng], {
        radius: 8,
        color: '#0B4F5C',
        weight: 3,
        fillColor: '#4CC3C8',
        fillOpacity: 1,
      })
        .bindPopup('<strong>Your Device Location</strong><br/>Stays private on your phone')
        .addTo(map);
    }
  }, [snapshot, tilesFailed, guestLocation]);

  useEffect(() => {
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      walkLineRef.current?.remove();
      guestMarkerRef.current?.remove();
      mapRef.current?.remove();
      mapRef.current = null;
      busMarkerRef.current = null;
      pickupMarkerRef.current = null;
      walkLineRef.current = null;
      guestMarkerRef.current = null;
    };
  }, [departureId]);

  const requestOnDeviceLocation = () => {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError('Browser geolocation unavailable; select nearby landmark below to estimate locally.');
      return;
    }
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGuestLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGeoBusy(false);
      },
      () => {
        setGeoError('Location permission not granted. Choose a nearby landmark on-device instead.');
        setGeoBusy(false);
      },
      { enableHighAccuracy: false, timeout: 4000 },
    );
  };

  if (!snapshot && !error) return <LoadingCard label="Connecting to live Kerala GPS stream..." />;

  const statusMeta = snapshot ? STATUS_LABELS[snapshot.pickupStatus] : STATUS_LABELS.NOT_STARTED;
  const secondsAgo = snapshot?.lastReportedLocation
    ? Math.max(0, Math.floor((nowMs - new Date(snapshot.lastReportedLocation.reportedAt).getTime()) / 1000))
    : null;
  const walkEstimate =
    snapshot && guestLocation
      ? computeOnDeviceWalkEstimate(guestLocation, snapshot.pickupPoint, snapshot.etaMinutes)
      : null;

  const renderCanIMakeItCard = () => (
    <div
      data-testid="f4-can-i-make-it"
      className="rounded-2xl bg-[var(--bg-surface-warm)] border border-[var(--border-soft)] p-4 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--primary)]">
          &ldquo;Can I Make It?&rdquo; Walking Check
        </span>
        <StatusChip label="On-Device Only" tone="sky" />
      </div>
      <p className="text-[11px] text-[var(--text-muted)]">
        Your GPS coordinates stay strictly inside this browser and are never sent to any server.
      </p>
      {walkEstimate ? (
        <div className="rounded-xl bg-[var(--bg-surface-card)] border border-[var(--border-soft)] p-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-sm font-bold text-[var(--text-primary)]">
              {walkEstimate.verdict === 'COMFORTABLE'
                ? `Leave in ${walkEstimate.leaveInMinutes} min`
                : walkEstimate.verdict === 'LEAVE_NOW'
                  ? 'Leave Now'
                  : 'Tight Timing'}
            </span>
            <StatusChip
              label={`${walkEstimate.distanceMeters}m · ~${walkEstimate.walkingMinutes}m walk`}
              tone={walkEstimate.verdict === 'COMFORTABLE' ? 'emerald' : walkEstimate.verdict === 'LEAVE_NOW' ? 'amber' : 'rose'}
            />
          </div>
          <p className="text-xs text-[var(--text-muted)]">{walkEstimate.message}</p>
          <button
            type="button"
            onClick={() => setGuestLocation(null)}
            className="text-[11px] font-bold text-[var(--lagoon-text)] underline"
          >
            Clear device location
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" loading={geoBusy} onClick={requestOnDeviceLocation}>
            <Icon name="pin" className="w-3.5 h-3.5" />
            Check From My Location
          </Button>
          {snapshot && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setGuestLocation({
                  lat: snapshot.pickupPoint.lat - 0.0045,
                  lng: snapshot.pickupPoint.lng - 0.003,
                })
              }
            >
              Simulate Nearby Stay (~550m)
            </Button>
          )}
        </div>
      )}
      {geoError && <p className="text-[11px] font-semibold text-[var(--danger)]">{geoError}</p>}
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-soft)] p-5 shadow-[var(--shadow-soft)] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[var(--go-surface)] border border-[var(--go)]/30 text-[var(--primary)] flex items-center justify-center shrink-0">
            <Icon name="bus" className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] uppercase tracking-widest text-[var(--lagoon-text)] font-bold">
                Live Shuttle &amp; Guide Tracking
              </p>
              <SimulationBadge mode="SIMULATION" label="SIMULATED GPS STREAM" />
            </div>
            <h2 className="font-display text-xl font-bold text-[var(--text-primary)] leading-tight mt-0.5">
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
            className="min-h-[44px] text-xs font-semibold rounded-xl border border-[var(--border-strong)] px-3.5 py-2 bg-[var(--bg-surface-subtle)] text-[var(--text-primary)]"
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
          <Button
            variant="outline"
            size="sm"
            className="lg:hidden"
            onClick={() => setPickupSheetOpen(true)}
          >
            Pickup Sheet
          </Button>
        </div>
      </div>

      {/* Status Stepper */}
      {snapshot && (
        <div className="rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-soft)] p-5 shadow-sm">
          <StatusStepper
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

        {/* Distinct Telemetry States + F4 Assistant */}
        {snapshot && (
          <div className="lg:col-span-4 rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-soft)] p-5 shadow-[var(--shadow-soft)] flex flex-col justify-between space-y-4">
            <div className="space-y-3.5">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
                Position Breakdown
              </h3>

              {renderCanIMakeItCard()}

              <div className="rounded-2xl bg-[var(--go-surface)] border border-[var(--go)]/30 p-4 space-y-1">
                <div className="flex items-center gap-2 text-[var(--go-ink-on-surface)] text-xs font-extrabold uppercase">
                  <Icon name="pin" className="w-4 h-4" />
                  <span>Pickup Point (Fixed Pin)</span>
                </div>
                <p className="text-sm font-bold text-[var(--text-primary)]">{snapshot.pickupPoint.label}</p>
                <p className="text-xs font-mono text-[var(--text-muted)]">
                  {snapshot.pickupPoint.lat.toFixed(4)}, {snapshot.pickupPoint.lng.toFixed(4)}
                </p>
              </div>

              <div className="rounded-2xl bg-[var(--watch-surface)] border border-[var(--watch-fill)]/35 p-4 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[var(--watch-ink-on-surface)] text-xs font-extrabold uppercase">
                    <Icon name="bus" className="w-4 h-4" />
                    Last Reported Location
                  </span>
                  {secondsAgo !== null && (
                    <span className="text-[11px] font-bold text-[var(--watch-ink-on-surface)]">{secondsAgo}s ago</span>
                  )}
                </div>
                {snapshot.lastReportedLocation ? (
                  <>
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Live simulated position · {snapshot.lastReportedLocation.speedKmh} km/h
                    </p>
                    <p className="text-xs font-mono text-[var(--text-muted)]">
                      {snapshot.lastReportedLocation.lat.toFixed(4)}, {snapshot.lastReportedLocation.lng.toFixed(4)}
                    </p>
                    <p className="text-[11px] text-[var(--watch-ink-on-surface)]">
                      Timestamp: {new Date(snapshot.lastReportedLocation.reportedAt).toLocaleTimeString()}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">No GPS ping emitted yet (NOT_STARTED)</p>
                )}
              </div>

              <div
                className={`rounded-2xl border p-4 space-y-1 ${
                  snapshot.confirmedArrivalAt
                    ? 'bg-[var(--go-btn)] text-[var(--go-btn-ink)] border-[var(--go)] shadow-md'
                    : 'bg-[var(--bg-surface-subtle)] text-[var(--text-primary)] border-[var(--border-soft)]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase">
                  <Icon name="check" className="w-4 h-4" />
                  <span>Confirmed Arrival</span>
                </div>
                {snapshot.confirmedArrivalAt ? (
                  <>
                    <p className="text-sm font-extrabold">Guide &amp; Shuttle Arrived</p>
                    <p className="text-xs opacity-90">
                      Confirmed at {new Date(snapshot.confirmedArrivalAt).toLocaleTimeString()}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">Not confirmed at pickup point yet</p>
                )}
              </div>
            </div>

            <p className="text-[11px] text-[var(--text-muted)] border-t border-[var(--border-soft)] pt-3">
              Tiles fallback switches automatically on OSM error or via the toggle above.
            </p>
          </div>
        )}
      </div>

      {/* Mobile Draggable Pickup BottomSheet */}
      {snapshot && (
        <BottomSheet
          open={pickupSheetOpen}
          title={snapshot.pickupPoint.label}
          subtitle="Live status, walking check & GPS breakdown"
          onClose={() => setPickupSheetOpen(false)}
        >
          {renderCanIMakeItCard()}
          <div className="rounded-2xl bg-[var(--bg-surface-subtle)] border border-[var(--border-soft)] p-4 text-xs space-y-1">
            <p className="font-bold text-[var(--text-primary)]">
              Status: {statusMeta.label} {snapshot.etaMinutes !== null ? `· ETA ${snapshot.etaMinutes} min` : ''}
            </p>
            {snapshot.lastReportedLocation && (
              <p className="font-mono text-[var(--text-muted)]">
                Shuttle: {snapshot.lastReportedLocation.lat.toFixed(4)}, {snapshot.lastReportedLocation.lng.toFixed(4)}
              </p>
            )}
          </div>
        </BottomSheet>
      )}
    </div>
  );
};

export default LivePickupApp;
