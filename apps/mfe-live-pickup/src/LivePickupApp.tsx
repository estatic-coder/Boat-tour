import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { DEMO_IDS, type PickupSnapshot } from '@excursions/shared-types';
import { LoadingCard, StatusBadge } from '@excursions/ui-kit';

export interface LivePickupProps {
  bffUrl: string;
  departureId?: string;
  refreshNonce?: number;
}

const STATUS_LABELS: Record<PickupSnapshot['pickupStatus'], { label: string; tone: 'slate' | 'amber' | 'emerald' }> = {
  NOT_STARTED: { label: 'Not started', tone: 'slate' },
  EN_ROUTE: { label: 'En route', tone: 'amber' },
  ARRIVED: { label: 'Arrived', tone: 'emerald' },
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
        { color: '#0f766e', dashArray: '6, 6', weight: 3 },
      ).addTo(map);
    }

    if (!pickupMarkerRef.current) {
      pickupMarkerRef.current = L.circleMarker([snapshot.pickupPoint.lat, snapshot.pickupPoint.lng], {
        radius: 10,
        color: '#065f46',
        fillColor: '#10b981',
        fillOpacity: 0.9,
      })
        .bindPopup(`Pickup Point: ${snapshot.pickupPoint.label}`)
        .addTo(map);
    } else {
      pickupMarkerRef.current.setLatLng([snapshot.pickupPoint.lat, snapshot.pickupPoint.lng]);
    }

    if (snapshot.lastReportedLocation) {
      const { lat, lng, speedKmh, reportedAt } = snapshot.lastReportedLocation;
      if (!busMarkerRef.current) {
        busMarkerRef.current = L.circleMarker([lat, lng], {
          radius: 9,
          color: '#b45309',
          fillColor: '#f59e0b',
          fillOpacity: 1,
        })
          .bindPopup(`Pickup Shuttle (${speedKmh} km/h @ ${new Date(reportedAt).toLocaleTimeString()})`)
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

  if (!snapshot && !error) return <LoadingCard label="Connecting to live pickup GPS stream..." />;

  const statusMeta = snapshot ? STATUS_LABELS[snapshot.pickupStatus] : STATUS_LABELS.NOT_STARTED;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-slate-500 font-semibold">Live Pickup Tracker</p>
          <h2 className="text-lg font-bold text-slate-900">
            {snapshot?.pickupPoint.label ?? 'Kerala Pickup Point'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Departure"
            value={departureId}
            onChange={(e) => {
              setTilesFailed(false);
              setDepartureId(e.target.value);
            }}
            className="text-xs rounded-xl border border-slate-300 px-3 py-1.5 bg-white"
          >
            <option value={DEMO_IDS.departures.alleppeyMorning}>Alleppey Boat (Morning)</option>
            <option value={DEMO_IDS.departures.alleppeyCoveredAlt}>Alleppey Boat (Afternoon)</option>
            <option value={DEMO_IDS.departures.munnarSunrise}>Munnar Tea Hike</option>
            <option value={DEMO_IDS.departures.trivandrumMissingGuide}>Trivandrum Heritage Walk</option>
          </select>
          <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
          <StatusBadge label={sseConnected ? 'SSE Live' : 'Polling/Reconnecting'} tone={sseConnected ? 'sky' : 'slate'} />
          <button
            type="button"
            onClick={() => setTilesFailed((v) => !v)}
            className="text-xs px-2.5 py-1 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50"
          >
            {tilesFailed ? 'Try Map Tiles' : 'Fallback View'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-300 p-3 text-sm text-rose-900">{error}</div>
      )}

      {/* Three Distinct Location States */}
      {snapshot && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5">
            <p className="text-xs font-bold uppercase text-emerald-800">1. Pickup Point (Fixed Pin)</p>
            <p className="text-sm font-semibold text-slate-900 mt-1">{snapshot.pickupPoint.label}</p>
            <p className="text-xs font-mono text-slate-600 mt-0.5">
              {snapshot.pickupPoint.lat.toFixed(4)}, {snapshot.pickupPoint.lng.toFixed(4)}
            </p>
          </div>

          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5">
            <p className="text-xs font-bold uppercase text-amber-900">2. Last Reported Bus/Guide Location</p>
            {snapshot.lastReportedLocation ? (
              <>
                <p className="text-sm font-semibold text-slate-900 mt-1">
                  {snapshot.lastReportedLocation.speedKmh} km/h · ETA {snapshot.etaMinutes ?? '--'} min
                </p>
                <p className="text-xs font-mono text-slate-600 mt-0.5">
                  {snapshot.lastReportedLocation.lat.toFixed(4)}, {snapshot.lastReportedLocation.lng.toFixed(4)} @{' '}
                  {new Date(snapshot.lastReportedLocation.reportedAt).toLocaleTimeString()}
                </p>
              </>
            ) : (
              <p className="text-sm text-slate-600 mt-1">No GPS ping emitted yet (Not started)</p>
            )}
          </div>

          <div className="rounded-xl bg-sky-50 border border-sky-200 p-3.5">
            <p className="text-xs font-bold uppercase text-sky-900">3. Confirmed Arrival</p>
            {snapshot.confirmedArrivalAt ? (
              <>
                <p className="text-sm font-bold text-emerald-800 mt-1">Guide &amp; Shuttle Arrived</p>
                <p className="text-xs text-slate-700 mt-0.5">
                  Confirmed at {new Date(snapshot.confirmedArrivalAt).toLocaleTimeString()}
                </p>
              </>
            ) : (
              <p className="text-sm text-slate-600 mt-1">Awaiting arrival confirmation at pickup point</p>
            )}
          </div>
        </div>
      )}

      {/* Map or Offline Tile Fallback */}
      {!tilesFailed ? (
        <div
          ref={mapContainerRef}
          data-testid="leaflet-map"
          className="h-96 w-full rounded-2xl border border-slate-200 shadow-sm overflow-hidden z-0"
        />
      ) : (
        <div
          data-testid="pickup-fallback-card"
          className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">Offline / Tile-Fallback Pickup View</h3>
            <StatusBadge label="Map Tiles Unavailable — Coordinate Mode" tone="amber" />
          </div>
          <p className="text-sm text-slate-600">
            Showing verified route checkpoints and live GPS coordinates without external map tiles:
          </p>
          <ol className="space-y-2">
            {snapshot?.routeWaypoints.map((wp, idx) => (
              <li
                key={wp.label}
                className="flex items-center justify-between rounded-xl bg-stone-50 border border-slate-200 px-4 py-2.5 text-sm"
              >
                <span className="font-semibold text-slate-800">
                  {idx + 1}. {wp.label}
                </span>
                <span className="font-mono text-xs text-slate-600">
                  {wp.lat.toFixed(4)}, {wp.lng.toFixed(4)}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
};

export default LivePickupApp;
