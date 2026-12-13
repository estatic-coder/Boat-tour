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
  TripCompleteScreen,
  VoyageProgressLine,
  createApiClient,
  emitAppEvent,
  type DepartureRouteDto,
} from '@excursions/ui-kit';
import { computeOnDeviceWalkEstimate, type GeoPoint } from './pickup-assistant';
import {
  ALLEPPEY_OSM_WATERWAY_COORDS,
  ALLEPPEY_OSM_WATERWAY_STOPS,
  buildRouteProfile,
  deriveTripPhase,
  interpolateRouteAtProgress,
  isSyntheticAlleppeyRoute,
  projectLatLngOntoRoute,
  resolveRouteProfileForSnapshot,
  type RouteProfile,
  type RouteSample,
} from './route-geometry';

export interface LivePickupProps {
  bffUrl: string;
  token?: string | null;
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
  token,
  departureId: propDepId,
  refreshNonce = 0,
}) => {
  const api = useMemo(() => createApiClient(bffUrl, token), [bffUrl, token]);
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
  const [followBoat, setFollowBoat] = useState(true);
  const [tripCompletedManual, setTripCompletedManual] = useState(false);
  const [dismissCompletedOverlay, setDismissCompletedOverlay] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );
  const [voyageSample, setVoyageSample] = useState<RouteSample | null>(null);
  const [apiRoute, setApiRoute] = useState<DepartureRouteDto | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const boatMarkerRef = useRef<L.Marker | null>(null);
  const fullRouteLayerRef = useRef<L.Polyline | null>(null);
  const travelledRouteLayerRef = useRef<L.Polyline | null>(null);
  const wakeTrailLayerRef = useRef<L.Polyline | null>(null);
  const stopLayersRef = useRef<L.CircleMarker[]>([]);
  const pickupMarkerRef = useRef<L.CircleMarker | null>(null);
  const guestMarkerRef = useRef<L.CircleMarker | null>(null);
  const walkLineRef = useRef<L.Polyline | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const currentProgressRef = useRef<number>(0);
  const autoZoomedApproachingRef = useRef<boolean>(false);
  const followBoatRef = useRef<boolean>(true);
  const vibratedArrivalRef = useRef<boolean>(false);
  const prevReducedRef = useRef<boolean>(prefersReducedMotion);
  const loadedTilesRef = useRef<number>(0);
  const tileErrorCountRef = useRef<number>(0);
  const fittedRouteRef = useRef<string | null>(null);

  useEffect(() => {
    followBoatRef.current = followBoat;
  }, [followBoat]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    setTripCompletedManual(false);
    setDismissCompletedOverlay(false);
    currentProgressRef.current = 0;
    autoZoomedApproachingRef.current = false;
    vibratedArrivalRef.current = false;
    loadedTilesRef.current = 0;
    tileErrorCountRef.current = 0;
    fittedRouteRef.current = null;
  }, [departureId]);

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
    void api
      .getDepartureRoute(departureId)
      .then((r) => {
        if (active) setApiRoute(r);
      })
      .catch(() => {
        if (active) setApiRoute(null);
      });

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

  const rawSyntheticProfile = useMemo<RouteProfile | null>(() => {
    if (apiRoute?.geojson?.coordinates && isSyntheticAlleppeyRoute(apiRoute.geojson.coordinates)) {
      return buildRouteProfile(
        departureId,
        apiRoute.geojson.coordinates.map(([lng, lat]) => [lng, lat] as [number, number]),
        (apiRoute.stops ?? []).map((s) => ({
          id: s.id,
          label: s.label,
          kind: s.kind.toLowerCase() as 'pickup' | 'waypoint' | 'dock',
          lat: s.lat,
          lng: s.lng,
        })),
      );
    }
    return null;
  }, [apiRoute, departureId]);

  const routeProfile = useMemo(() => {
    if (
      departureId === DEMO_IDS.departures.alleppeyMorning ||
      departureId === DEMO_IDS.departures.alleppeyCoveredAlt ||
      isSyntheticAlleppeyRoute(apiRoute?.geojson?.coordinates)
    ) {
      return buildRouteProfile(departureId, ALLEPPEY_OSM_WATERWAY_COORDS, ALLEPPEY_OSM_WATERWAY_STOPS);
    }
    if (apiRoute?.geojson?.coordinates && apiRoute.geojson.coordinates.length >= 2) {
      return buildRouteProfile(
        departureId,
        apiRoute.geojson.coordinates.map(([lng, lat]) => [lng, lat] as [number, number]),
        (apiRoute.stops ?? []).map((s) => ({
          id: s.id,
          label: s.label,
          kind: s.kind.toLowerCase() as 'pickup' | 'waypoint' | 'dock',
          lat: s.lat,
          lng: s.lng,
        })),
      );
    }
    return snapshot ? resolveRouteProfileForSnapshot(snapshot) : null;
  }, [apiRoute, departureId, snapshot]);

  const mapLatLngToProgressMeters = (profile: RouteProfile, lat: number, lng: number): number => {
    const direct = projectLatLngOntoRoute(profile, lat, lng);
    if (rawSyntheticProfile && direct.deviationMeters > 350) {
      const rawProj = projectLatLngOntoRoute(rawSyntheticProfile, lat, lng);
      const frac = rawProj.progressMeters / Math.max(1, rawSyntheticProfile.totalMeters);
      return Math.max(0, Math.min(profile.totalMeters, frac * profile.totalMeters));
    }
    return direct.progressMeters;
  };

  // Helper to build top-down SVG boat hull with optional ripple & bobbing
  const buildBoatHtml = (bearingDeg: number, reduced: boolean) => `
    <div style="position:relative;width:40px;height:40px;display:flex;align-items:center;justify-content:center;" data-testid="f10-boat-marker">
      ${reduced ? '' : '<span class="ke-boat-ripple" style="position:absolute;inset:2px;border-radius:9999px;border:2px solid #E8743B;pointer-events:none;"></span>'}
      <div class="ke-boat-hull ${reduced ? '' : 'ke-boat-bob'}" style="transform:rotate(${bearingDeg.toFixed(1)}deg);transform-origin:center;">
        <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
          <path d="M16 2 C21 9 23 18 21 28 L16 25 L11 28 C9 18 11 9 16 2 Z" fill="#E8743B" stroke="#F6EFE8" stroke-width="1.8" />
          <rect x="14" y="11" width="4" height="8" rx="1.5" fill="#1A0D06" />
          <path d="M16 6 L22 9 L16 11 Z" fill="#FFB27A" />
        </svg>
      </div>
    </div>
  `;

  // 60 fps curved route-following boat animation (zero per-frame React re-render)
  useEffect(() => {
    if (!snapshot || !routeProfile || tilesFailed || !mapContainerRef.current) return;

    if (!mapRef.current) {
      const map = L.map(mapContainerRef.current).setView(
        [routeProfile.coordinates[0][1], routeProfile.coordinates[0][0]],
        14,
      );
      const tiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 18,
      });
      tiles.on('tileload', () => {
        loadedTilesRef.current += 1;
        tileErrorCountRef.current = 0;
      });
      tiles.on('tileerror', () => {
        tileErrorCountRef.current += 1;
        if (loadedTilesRef.current === 0 && tileErrorCountRef.current >= 3) {
          setTilesFailed(true);
        }
      });
      tiles.addTo(map);
      map.on('dragstart', () => setFollowBoat(false));
      mapRef.current = map;
    }

    const map = mapRef.current;

    // Two-layer route polyline (pale full route + darker travelled track)
    fullRouteLayerRef.current?.remove();
    fullRouteLayerRef.current = L.polyline(
      routeProfile.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]),
      { color: '#FFB27A', opacity: 0.42, dashArray: '6, 8', weight: 4 },
    ).addTo(map);
    if (fittedRouteRef.current !== departureId) {
      fittedRouteRef.current = departureId;
      map.fitBounds(fullRouteLayerRef.current.getBounds(), { padding: [28, 28], maxZoom: 14 });
    }

    if (!travelledRouteLayerRef.current) {
      travelledRouteLayerRef.current = L.polyline([], { color: '#E8743B', opacity: 0.96, weight: 5 }).addTo(map);
    }
    if (!wakeTrailLayerRef.current) {
      wakeTrailLayerRef.current = L.polyline([], {
        color: '#FFB27A',
        opacity: 0.85,
        dashArray: '2, 6',
        weight: 3,
      }).addTo(map);
    }

    // Stop nodes (pickup + waypoints + dock)
    stopLayersRef.current.forEach((m) => m.remove());
    const targetProgress = snapshot.lastReportedLocation
      ? mapLatLngToProgressMeters(
          routeProfile,
          snapshot.lastReportedLocation.lat,
          snapshot.lastReportedLocation.lng,
        )
      : snapshot.confirmedArrivalAt
        ? mapLatLngToProgressMeters(routeProfile, snapshot.pickupPoint.lat, snapshot.pickupPoint.lng)
        : 0;

    const targetSample = interpolateRouteAtProgress(routeProfile, targetProgress);
    stopLayersRef.current = routeProfile.stops.map((stop) => {
      const done = targetSample.completedStopIds.includes(stop.id);
      return L.circleMarker([stop.lat, stop.lng], {
        radius: stop.kind === 'pickup' ? 10 : 7,
        color: done ? '#5FCB8A' : '#E8743B',
        weight: 2.5,
        fillColor: done ? '#5FCB8A' : stop.kind === 'pickup' ? '#FFB27A' : '#F6EFE8',
        fillOpacity: 1,
      })
        .bindPopup(`<strong>${done ? '✓ ' : ''}${stop.label}</strong> (${stop.kind})`)
        .addTo(map);
    });

    const pickupStop = routeProfile.stops.find((s) => s.kind === 'pickup') ?? routeProfile.stops[0];
    const pickupLat = pickupStop?.lat ?? snapshot.pickupPoint.lat;
    const pickupLng = pickupStop?.lng ?? snapshot.pickupPoint.lng;
    const pickupLabel = pickupStop?.label ?? snapshot.pickupPoint.label;
    if (!pickupMarkerRef.current) {
      pickupMarkerRef.current = L.circleMarker([pickupLat, pickupLng], {
        radius: 12,
        color: '#E8743B',
        weight: 2.5,
        fillColor: '#FFB27A',
        fillOpacity: 0.35,
      })
        .bindPopup(`<strong>Fixed Pickup Point</strong><br/>${pickupLabel}`)
        .addTo(map);
    } else {
      pickupMarkerRef.current.setLatLng([pickupLat, pickupLng]);
    }

    if (snapshot.confirmedArrivalAt && !vibratedArrivalRef.current) {
      vibratedArrivalRef.current = true;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(75);
      }
    }

    const applySampleToMap = (sample: RouteSample) => {
      const icon = L.divIcon({
        className: 'ke-boat-divicon',
        html: buildBoatHtml(sample.bearingDeg, prefersReducedMotion),
        iconSize: [40, 40],
        iconAnchor: [20, 20],
      });
      if (!boatMarkerRef.current) {
        prevReducedRef.current = prefersReducedMotion;
        boatMarkerRef.current = L.marker([sample.lat, sample.lng], {
          icon,
          title: 'Kerala excursion boat live position',
          alt: 'Kerala excursion boat live position',
        })
          .bindPopup(`<strong>Kerala Excursion Boat</strong><br/>Bearing ${Math.round(sample.bearingDeg)}°`)
          .addTo(map);
      } else {
        if (prevReducedRef.current !== prefersReducedMotion) {
          prevReducedRef.current = prefersReducedMotion;
          boatMarkerRef.current.setIcon(icon);
        }
        boatMarkerRef.current.setLatLng([sample.lat, sample.lng]);
        const el = boatMarkerRef.current.getElement()?.querySelector('.ke-boat-hull') as HTMLElement | null;
        if (el) {
          el.style.transform = `rotate(${sample.bearingDeg.toFixed(1)}deg)`;
        }
      }
      travelledRouteLayerRef.current?.setLatLngs(
        sample.travelledCoords.map(([lng, lat]) => [lat, lng] as [number, number]),
      );
      if (prefersReducedMotion) {
        wakeTrailLayerRef.current?.setLatLngs([]);
      } else {
        const wakeStart = Math.max(0, sample.progressMeters - 260);
        const wakePts: Array<[number, number]> = [];
        for (let step = 0; step <= 4; step++) {
          const s = interpolateRouteAtProgress(
            routeProfile,
            wakeStart + ((sample.progressMeters - wakeStart) * step) / 4,
          );
          wakePts.push([s.lat, s.lng]);
        }
        wakeTrailLayerRef.current?.setLatLngs(wakePts);
      }
    };

    const gapMeters = Math.abs(targetProgress - currentProgressRef.current);
    const phase = deriveTripPhase(snapshot, targetSample.progressPct, tripCompletedManual);
    if (phase === 'APPROACHING' && !autoZoomedApproachingRef.current && targetSample.activeStop) {
      autoZoomedApproachingRef.current = true;
      map.fitBounds(
        [
          [targetSample.lat, targetSample.lng],
          [targetSample.activeStop.lat, targetSample.activeStop.lng],
        ],
        { padding: [48, 48], maxZoom: 16, animate: !prefersReducedMotion },
      );
    }

    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    setVoyageSample(targetSample);
    if (prefersReducedMotion || gapMeters > routeProfile.totalMeters * 0.45 || gapMeters < 1) {
      currentProgressRef.current = targetProgress;
      const sample = interpolateRouteAtProgress(routeProfile, targetProgress);
      applySampleToMap(sample);
      if (followBoatRef.current && phase !== 'APPROACHING') {
        map.panTo([sample.lat, sample.lng], { animate: !prefersReducedMotion });
      }
    } else {
      const startProgress = currentProgressRef.current;
      const startTime = performance.now();
      const duration = 280;
      const tick = (now: number) => {
        const linearT = Math.min(1, (now - startTime) / duration);
        const easedT = 1 - Math.pow(1 - linearT, 3);
        const nextDist = startProgress + (targetProgress - startProgress) * easedT;
        currentProgressRef.current = nextDist;
        const sample = interpolateRouteAtProgress(routeProfile, nextDist);
        applySampleToMap(sample);
        if (linearT < 1) {
          animFrameRef.current = requestAnimationFrame(tick);
        } else if (followBoatRef.current && phase !== 'APPROACHING') {
          map.panTo([sample.lat, sample.lng], { animate: true });
        }
      };
      animFrameRef.current = requestAnimationFrame(tick);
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
        { color: '#7FB7FF', dashArray: '4, 8', weight: 3 },
      ).addTo(map);
      guestMarkerRef.current = L.circleMarker([guestLocation.lat, guestLocation.lng], {
        radius: 8,
        color: '#F6EFE8',
        weight: 2.5,
        fillColor: '#7FB7FF',
        fillOpacity: 1,
      })
        .bindPopup('<strong>Your Device Location</strong><br/>Stays private on your phone')
        .addTo(map);
    }
  }, [snapshot, routeProfile, tilesFailed, guestLocation, prefersReducedMotion, tripCompletedManual]);

  useEffect(() => {
    if (!snapshot || !routeProfile || !tilesFailed) return;
    const progress = snapshot.lastReportedLocation
      ? mapLatLngToProgressMeters(
          routeProfile,
          snapshot.lastReportedLocation.lat,
          snapshot.lastReportedLocation.lng,
        )
      : 0;
    setVoyageSample(interpolateRouteAtProgress(routeProfile, progress));
  }, [snapshot, routeProfile, tilesFailed, rawSyntheticProfile]);

  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      mapRef.current?.invalidateSize({ pan: false });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [tilesFailed]);

  useEffect(() => {
    const timer = setTimeout(() => {
      mapRef.current?.invalidateSize({ pan: false });
    }, 60);
    return () => clearTimeout(timer);
  }, [tripCompletedManual, dismissCompletedOverlay, tilesFailed]);

  useEffect(() => {
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      fullRouteLayerRef.current?.remove();
      travelledRouteLayerRef.current?.remove();
      wakeTrailLayerRef.current?.remove();
      stopLayersRef.current.forEach((m) => m.remove());
      walkLineRef.current?.remove();
      guestMarkerRef.current?.remove();
      mapRef.current?.remove();
      mapRef.current = null;
      boatMarkerRef.current = null;
      fullRouteLayerRef.current = null;
      travelledRouteLayerRef.current = null;
      wakeTrailLayerRef.current = null;
      stopLayersRef.current = [];
      pickupMarkerRef.current = null;
      walkLineRef.current = null;
      guestMarkerRef.current = null;
      fittedRouteRef.current = null;
    };
  }, [departureId, tilesFailed]);

  useEffect(() => {
    if (tilesFailed) return;
    loadedTilesRef.current = 0;
    tileErrorCountRef.current = 0;
    const timer = window.setTimeout(() => {
      if (loadedTilesRef.current === 0 && mapRef.current) {
        setTilesFailed(true);
      }
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [departureId, tilesFailed]);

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

  const fallbackSample =
    routeProfile && !voyageSample
      ? interpolateRouteAtProgress(
          routeProfile,
          snapshot?.lastReportedLocation
            ? mapLatLngToProgressMeters(
                routeProfile,
                snapshot.lastReportedLocation.lat,
                snapshot.lastReportedLocation.lng,
              )
            : 0,
        )
      : voyageSample;

  const activeProgressPct = fallbackSample?.progressPct ?? 0;
  const activePhase = snapshot
    ? deriveTripPhase(snapshot, activeProgressPct, tripCompletedManual)
    : 'BOARDING';

  const mappedStops = useMemo(
    () =>
      (routeProfile?.stops ?? []).map((stop) => ({
        id: stop.id,
        label: stop.label,
        kind: stop.kind,
        lat: stop.lat,
        lng: stop.lng,
        completed: fallbackSample?.completedStopIds.includes(stop.id) ?? false,
      })),
    [routeProfile, fallbackSample],
  );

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
      className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-4 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--accent-hover)]">
          &ldquo;Can I Make It?&rdquo; Walking Check
        </span>
        <StatusChip label="On-Device Only" tone="sky" />
      </div>
      <p className="text-[11px] text-[var(--text-muted)]">
        Your GPS coordinates stay strictly inside this browser and are never sent to any server.
      </p>
      {walkEstimate ? (
        <div className="rounded-xl ch-glass p-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display-italic text-sm font-bold text-[var(--text-primary)]">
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
            className="text-[11px] font-bold text-[var(--accent-hover)] underline"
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
      {geoError && <p className="text-[11px] font-semibold text-[var(--risk)]">{geoError}</p>}
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="rounded-3xl ch-glass p-5 shadow-[var(--shadow-glass)] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[rgba(232,116,59,0.16)] border border-[var(--accent)]/40 text-[var(--accent-hover)] flex items-center justify-center shrink-0">
            <Icon name="bus" className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] font-mono uppercase tracking-widest text-[var(--accent-hover)] font-bold">
                Live Shuttle &amp; Guide Tracking
              </p>
              <SimulationBadge mode="SIMULATION" label="SIMULATED GPS STREAM" />
            </div>
            <h2 className="font-display-italic text-xl font-bold text-[var(--text-primary)] leading-tight mt-0.5">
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
            className="min-h-[44px] text-xs font-semibold rounded-xl border border-[var(--border-strong)] px-3.5 py-2 bg-[var(--bg-raised)] text-[var(--text-primary)]"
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

      {/* 5-Stage V2.1 TripPhase Stepper & Horizontal Voyage Line */}
      {snapshot && (
        <div className="rounded-3xl ch-glass p-5 shadow-[var(--shadow-glass)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <StatusChip label={`Phase: ${activePhase}`} tone={activePhase === 'COMPLETED' || activePhase === 'ARRIVED' ? 'emerald' : activePhase === 'APPROACHING' ? 'amber' : 'sky'} />
              {prefersReducedMotion && <StatusChip label="Reduced Motion Active" tone="slate" />}
            </div>
            {(activePhase === 'ARRIVED' || snapshot.pickupStatus === 'ARRIVED') && activePhase !== 'COMPLETED' && (
              <Button size="sm" variant="accent" onClick={() => setTripCompletedManual(true)}>
                Complete Voyage Summary
              </Button>
            )}
          </div>
          <StatusStepper
            activeKey={activePhase}
            steps={[
              { key: 'BOARDING', label: 'BOARDING', caption: 'Docking & manifest' },
              { key: 'CRUISING', label: 'CRUISING', caption: 'Waterway curved route' },
              { key: 'APPROACHING', label: 'APPROACHING', caption: '<= 5 min to pickup' },
              { key: 'ARRIVED', label: 'ARRIVED', caption: 'Docked at jetty' },
              { key: 'COMPLETED', label: 'COMPLETED', caption: 'Voyage summary' },
            ]}
          />
          <VoyageProgressLine
            stops={mappedStops}
            progressPct={activePhase === 'COMPLETED' ? 100 : activeProgressPct}
            etaMinutes={snapshot.etaMinutes}
            distanceRemainingMeters={fallbackSample?.distanceRemainingMeters}
            reducedMotion={prefersReducedMotion}
          />
        </div>
      )}

      {activePhase === 'APPROACHING' && snapshot && (
        <div
          role="status"
          data-testid="f10-approaching-banner"
          className="rounded-2xl bg-[var(--watch-surface)] border border-[var(--watch-border)] px-4 py-3 text-xs font-bold text-[var(--watch)] flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            Your boat is about {Math.max(1, snapshot.etaMinutes ?? 4)} minutes away from {snapshot.pickupPoint.label}.
          </span>
          <StatusChip label="APPROACHING PICKUP" tone="amber" pulse={!prefersReducedMotion} />
        </div>
      )}

      {activePhase === 'COMPLETED' && snapshot && !dismissCompletedOverlay ? (
        <div className="space-y-4">
          <TripCompleteScreen
            tourTitle={snapshot.pickupPoint.label.replace(' (Pickup)', '')}
            totalMinutes={28}
            totalMeters={routeProfile?.totalMeters ?? 2850}
            stopsVisited={mappedStops.map((s) => s.label)}
            onBookAnother={() => {
              if (typeof window !== 'undefined') window.location.assign('/tours');
            }}
            onViewTicket={() => {
              if (typeof window !== 'undefined') window.location.assign('/account');
            }}
          />
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setDismissCompletedOverlay(true);
              setTripCompletedManual(false);
              setTimeout(() => mapRef.current?.invalidateSize({ pan: false }), 50);
            }}
          >
            Return to Live Route Map
          </Button>
        </div>
      ) : activePhase === 'COMPLETED' && snapshot && dismissCompletedOverlay ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--go-border)] bg-[var(--go-surface)] px-4 py-2.5 text-xs">
          <span className="font-bold text-[var(--go)]">
            Voyage completed along {mappedStops[0]?.label} → {mappedStops[mappedStops.length - 1]?.label}.
          </span>
          <Button size="sm" variant="primary" onClick={() => setDismissCompletedOverlay(false)}>
            View Voyage Summary
          </Button>
        </div>
      ) : null}

      {connectionLost && (
        <div
          role="alert"
          className="rounded-2xl bg-[var(--watch-surface)] border border-[var(--watch-border)] px-4 py-3 text-xs font-bold text-[var(--watch)] flex items-center justify-between gap-2"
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
            <div className="ch-dark-map relative rounded-3xl border border-[var(--border-soft)] shadow-[var(--shadow-glass)] overflow-hidden bg-[var(--water-deep)] h-[28rem] lg:h-[calc(100vh-18rem)] lg:min-h-[30rem]">
              <div
                ref={mapContainerRef}
                data-testid="leaflet-map"
                style={{ backgroundColor: 'var(--water-deep)' }}
                className="w-full h-full z-0"
              />
              {snapshot && (
                <div className="absolute top-4 right-4 z-[400] flex items-center gap-2">
                  <Button
                    size="sm"
                    variant={followBoat ? 'primary' : 'accent'}
                    onClick={() => {
                      setFollowBoat(true);
                      if (mapRef.current && fallbackSample) {
                        mapRef.current.panTo([fallbackSample.lat, fallbackSample.lng], { animate: !prefersReducedMotion });
                      }
                    }}
                  >
                    {followBoat ? 'Following Boat' : 'Recenter Boat'}
                  </Button>
                </div>
              )}
              {snapshot && (
                <div className="absolute bottom-4 left-4 right-4 sm:right-auto sm:min-w-[270px] z-[400] rounded-2xl ch-glass-strong border border-[var(--border-strong)] p-3.5 shadow-[var(--shadow-glass)] flex items-center justify-between gap-4">
                  <div>
                    <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">Live ETA · {activePhase}</p>
                    <p className="text-lg font-black text-[var(--text-primary)]">
                      {snapshot.pickupStatus === 'ARRIVED'
                        ? 'At Pickup Point'
                        : snapshot.etaMinutes !== null
                          ? `${snapshot.etaMinutes} mins away`
                          : 'Awaiting dispatch'}
                    </p>
                  </div>
                  <StatusChip label={statusMeta.label} tone={statusMeta.tone} pulse={statusMeta.pulse && !prefersReducedMotion} />
                </div>
              )}
            </div>
          ) : (
            snapshot && (
              <MapFallback
                snapshot={snapshot}
                routeCoords={routeProfile?.coordinates}
                travelledCoords={fallbackSample?.travelledCoords}
                boatPos={
                  fallbackSample
                    ? { lat: fallbackSample.lat, lng: fallbackSample.lng, bearingDeg: fallbackSample.bearingDeg }
                    : null
                }
                progressPct={activeProgressPct}
                stops={mappedStops}
                reducedMotion={prefersReducedMotion}
              />
            )
          )}
        </div>

        {/* Distinct Telemetry States + F4 Assistant */}
        {snapshot && (
          <div className="lg:col-span-4 rounded-3xl ch-glass p-5 shadow-[var(--shadow-glass)] flex flex-col justify-between space-y-4">
            <div className="space-y-3.5">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
                Position Breakdown
              </h3>

              {renderCanIMakeItCard()}

              <div className="rounded-2xl bg-[var(--go-surface)] border border-[var(--go-border)] p-4 space-y-1">
                <div className="flex items-center gap-2 text-[var(--go)] text-xs font-extrabold uppercase">
                  <Icon name="pin" className="w-4 h-4" />
                  <span>Pickup Point (Fixed Pin)</span>
                </div>
                <p className="text-sm font-bold text-[var(--text-primary)]">{snapshot.pickupPoint.label}</p>
                <p className="text-xs font-mono text-[var(--text-muted)]">
                  {snapshot.pickupPoint.lat.toFixed(4)}, {snapshot.pickupPoint.lng.toFixed(4)}
                </p>
              </div>

              <div className="rounded-2xl bg-[var(--watch-surface)] border border-[var(--watch-border)] p-4 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[var(--watch)] text-xs font-extrabold uppercase">
                    <Icon name="bus" className="w-4 h-4" />
                    Last Reported Location
                  </span>
                  {secondsAgo !== null && (
                    <span className="text-[11px] font-bold text-[var(--watch)]">{secondsAgo}s ago</span>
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
                    <p className="text-[11px] text-[var(--watch)]">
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
                    ? 'bg-[var(--go-surface)] text-[var(--go)] border-[var(--go)] shadow-[var(--shadow-glow)]'
                    : 'bg-[var(--bg-raised)] text-[var(--text-primary)] border-[var(--border-soft)]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase">
                  <Icon name="check" className="w-4 h-4" />
                  <span>Confirmed Arrival</span>
                </div>
                {snapshot.confirmedArrivalAt ? (
                  <>
                    <p className="text-sm font-extrabold">Guide &amp; Shuttle Arrived</p>
                    <p className="text-xs">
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
          subtitle={`${activePhase} · ${activeProgressPct}% route progress`}
          onClose={() => setPickupSheetOpen(false)}
        >
          <VoyageProgressLine
            stops={mappedStops}
            progressPct={activeProgressPct}
            etaMinutes={snapshot.etaMinutes}
            distanceRemainingMeters={fallbackSample?.distanceRemainingMeters}
            reducedMotion={prefersReducedMotion}
          />
          {renderCanIMakeItCard()}
          <div className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-4 text-xs space-y-1">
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
