import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { DEMO_IDS, type PickupSnapshot } from '@excursions/shared-types';
import { Icon, LoadingCard, StatusBadge } from '@excursions/ui-kit';

export interface LivePickupProps {
  bffUrl: string;
  departureId?: string;
  refreshNonce?: number;
}

const STATUS_LABELS: Record<
  PickupSnapshot['pickupStatus'],
  { label: string; tone: 'slate' | 'amber' | 'emerald'; pulse: boolean }
> = {
  NOT_STARTED: { label: 'Not started', tone: 'slate', pulse: false },
  EN_ROUTE: { label: 'En route', tone: 'amber', pulse: true },
  ARRIVED: { label: 'Arrived', tone: 'emerald', pulse: true },
};

export const LivePickupApp: React.FC<LivePickupProps> = ({
  bffUrl,
  departureId: propDepId,
  refreshNonce = 0,
}) => {
  const [departureId, setDepartureId] = useState(propDepId || DEMO_IDS.departures.alleppeyMorning);
  const [snapshot, setSnapshot] = useState<PickupSnapshot | null>(null);
  const [tilesFailed, setTilesFailed] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const busMarkerRef = useRef<L.CircleMarker | null>(null);
  const pickupMarkerRef = useRef<L.CircleMarker | null>(null);

  useEffect(() => {
    if (propDepId) setDepartureId(propDepId);
  }, [propDepId]);

  useEffect(() => {
    let active = true;
    const loadSnapshot = async () => {
      try {
        const res = await fetch(`${bffUrl}/departures/${departureId}/pickup`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as PickupSnapshot;
        if (active) {
          setSnapshot(data);
          setError(null);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to fetch pickup status');
      }
    };
    void loadSnapshot();

    const es = new EventSource(`${bffUrl}/departures/${departureId}/pickup/stream`);
    es.onopen = () => setSseConnected(true);
    es.addEventListener('snapshot', (ev) => {
      const data = JSON.parse((ev as MessageEvent).data) as PickupSnapshot;
      setSnapshot(data);
    });
    es.addEventListener('pickup', (ev) => {
      const data = JSON.parse((ev as MessageEvent).data) as {
        lat: number;
        lng: number;
        pickupStatus: PickupSnapshot['pickupStatus'];
        speedKmh: number;
        headingDeg: number;
        etaMinutes: number;
        reportedAt: string;
      };
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              pickupStatus: data.pickupStatus,
              etaMinutes: data.etaMinutes,
              confirmedArrivalAt: data.pickupStatus === 'ARRIVED' ? data.reportedAt : prev.confirmedArrivalAt,
              lastReportedLocation: {
                lat: data.lat,
                lng: data.lng,
                speedKmh: data.speedKmh,
                headingDeg: data.headingDeg,
                reportedAt: data.reportedAt,
              },
              updatedAt: data.reportedAt,
            }
          : prev,
      );
    });
    es.onerror = () => setSseConnected(false);

    return () => {
      active = false;
      es.close();
    };
  }, [bffUrl, departureId, refreshNonce]);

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
        .bindPopup(`<strong>Pickup Point</strong><br/>${snapshot.pickupPoint.label}`)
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
          .bindPopup(`<strong>Pickup Shuttle</strong><br/>${speedKmh} km/h @ ${new Date(reportedAt).toLocaleTimeString()}`)
          .addTo(map);
      } else {
        busMarkerRef.current.setLatLng([lat, lng]);
      }
      map.panTo([lat, lng], { animate: true });
    }
  }, [snapshot, tilesFailed]);

  useEffect(() => {
    return () => {
      mapRef.current?.remove();
      mapRef.current = null;
      busMarkerRef.current = null;
      pickupMarkerRef.current = null;
    };
  }, [departureId]);

  if (!snapshot && !error) return <LoadingCard label="Connecting to live Kerala GPS stream..." />;

  const statusMeta = snapshot ? STATUS_LABELS[snapshot.pickupStatus] : STATUS_LABELS.NOT_STARTED;

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="rounded-3xl bg-white border border-slate-200/90 p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-center shrink-0">
            <Icon name="bus" className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-widest text-emerald-700 font-bold">
              Live Shuttle &amp; Guide Tracking
            </p>
            <h2 className="text-xl font-extrabold text-slate-900 leading-tight">
              {snapshot?.pickupPoint.label ?? 'Kerala Pickup Point'}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Departure"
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
          <StatusBadge label={statusMeta.label} tone={statusMeta.tone} pulse={statusMeta.pulse} />
          <StatusBadge label={sseConnected ? 'SSE Connected' : 'Reconnecting'} tone={sseConnected ? 'sky' : 'slate'} />
          <button
            type="button"
            onClick={() => setTilesFailed((v) => !v)}
            className="text-xs font-semibold px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition"
          >
            {tilesFailed ? 'Show Map' : 'Offline Fallback'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-900">{error}</div>
      )}

      {/* Map-First Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8">
          {!tilesFailed ? (
            <div className="relative rounded-3xl border border-slate-200 shadow-md overflow-hidden bg-slate-100 h-[28rem]">
              <div ref={mapContainerRef} data-testid="leaflet-map" className="w-full h-full z-0" />
              {snapshot && (
                <div className="absolute bottom-4 left-4 right-4 sm:right-auto sm:min-w-[260px] z-[400] rounded-2xl bg-white/95 backdrop-blur-md border border-slate-200/80 p-3.5 shadow-lg flex items-center justify-between gap-4">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Live ETA</p>
                    <p className="text-lg font-black text-slate-900">
                      {snapshot.pickupStatus === 'ARRIVED'
                        ? 'At Pickup Point'
                        : snapshot.etaMinutes !== null
                          ? `${snapshot.etaMinutes} mins away`
                          : 'Awaiting dispatch'}
                    </p>
                  </div>
                  <StatusBadge label={statusMeta.label} tone={statusMeta.tone} pulse={statusMeta.pulse} />
                </div>
              )}
            </div>
          ) : (
            <div
              data-testid="pickup-fallback-card"
              className="rounded-3xl border-2 border-dashed border-amber-300 bg-white p-6 space-y-4 h-full"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">Coordinate Route Fallback</h3>
                  <p className="text-xs text-slate-500">Map tiles unavailable — live telemetry remains active via SSE.</p>
                </div>
                <StatusBadge label="Tile Fallback Mode" tone="amber" />
              </div>
              <ol className="space-y-2.5">
                {snapshot?.routeWaypoints.map((wp, idx) => (
                  <li
                    key={wp.label}
                    className="flex items-center justify-between rounded-2xl bg-stone-50 border border-slate-200 px-4 py-3 text-sm"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-6 h-6 rounded-full bg-emerald-700 text-white text-xs font-bold flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <span className="font-semibold text-slate-800">{wp.label}</span>
                    </div>
                    <span className="font-mono text-xs text-slate-500">
                      {wp.lat.toFixed(4)}, {wp.lng.toFixed(4)}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>

        {/* 3-State Telemetry Panel */}
        {snapshot && (
          <div className="lg:col-span-4 rounded-3xl bg-white border border-slate-200/90 p-5 shadow-sm flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-500">
                Verification Milestones
              </h3>

              {/* 1. Pickup Point */}
              <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-4 space-y-1">
                <div className="flex items-center gap-2 text-emerald-800 text-xs font-extrabold uppercase">
                  <Icon name="pin" className="w-4 h-4" />
                  <span>1. Fixed Pickup Point</span>
                </div>
                <p className="text-sm font-bold text-slate-900">{snapshot.pickupPoint.label}</p>
                <p className="text-xs font-mono text-slate-600">
                  {snapshot.pickupPoint.lat.toFixed(4)}, {snapshot.pickupPoint.lng.toFixed(4)}
                </p>
              </div>

              {/* 2. Last Reported Location */}
              <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-4 space-y-1">
                <div className="flex items-center gap-2 text-amber-900 text-xs font-extrabold uppercase">
                  <Icon name="bus" className="w-4 h-4" />
                  <span>2. Last Reported Bus GPS</span>
                </div>
                {snapshot.lastReportedLocation ? (
                  <>
                    <p className="text-sm font-bold text-slate-900">
                      {snapshot.lastReportedLocation.speedKmh} km/h · ETA {snapshot.etaMinutes ?? '--'} min
                    </p>
                    <p className="text-xs font-mono text-slate-600">
                      {snapshot.lastReportedLocation.lat.toFixed(4)}, {snapshot.lastReportedLocation.lng.toFixed(4)}
                    </p>
                    <p className="text-[11px] text-amber-800">
                      Updated {new Date(snapshot.lastReportedLocation.reportedAt).toLocaleTimeString()}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-slate-600">No GPS ping emitted yet (Not started)</p>
                )}
              </div>

              {/* 3. Confirmed Arrival */}
              <div
                className={`rounded-2xl border p-4 space-y-1 ${
                  snapshot.confirmedArrivalAt
                    ? 'bg-emerald-600 text-white border-emerald-700 shadow-md'
                    : 'bg-stone-50 text-slate-700 border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase">
                  <Icon name="check" className="w-4 h-4" />
                  <span>3. Confirmed Arrival</span>
                </div>
                {snapshot.confirmedArrivalAt ? (
                  <>
                    <p className="text-sm font-extrabold">Guide &amp; Shuttle Arrived</p>
                    <p className="text-xs text-emerald-100">
                      Verified at {new Date(snapshot.confirmedArrivalAt).toLocaleTimeString()}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-slate-500">Waiting for arrival at pickup jetty/gate</p>
                )}
              </div>
            </div>

            <p className="text-[11px] text-slate-400 border-t border-slate-100 pt-3">
              Streamed over BFF SSE (`pickup.location.updated`), persisted in MongoDB `gps_logs` &amp; Redis.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default LivePickupApp;
