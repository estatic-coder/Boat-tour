import { randomUUID } from 'node:crypto';
import { etaMinutes, interpolateRoute, routeLengthM, type RouteWaypoint } from './interpolate.js';

export type GuideStatus = 'NOT_STARTED' | 'EN_ROUTE' | 'ARRIVED';
export type TripPhase = 'BOARDING' | 'CRUISING' | 'APPROACHING' | 'ARRIVED' | 'COMPLETED';

export interface TripPhaseEvent {
  id: string;
  type: 'trip.phase.changed';
  version: 1;
  key: string;
  occurredAt: string;
  payload: {
    departureId: string;
    previousPhase: TripPhase | null;
    phase: TripPhase;
    progressPct: number;
  };
}

/** Proposal envelope (packages/contracts/events.schema.json). Existing
 *  tracking-ops uses eventId/eventType names - see CR-002. */
export interface PickupLocationEvent {
  id: string;
  type: 'pickup.location.updated';
  version: 1;
  key: string;
  occurredAt: string;
  payload: {
    departureId: string;
    lat: number;
    lng: number;
    guideStatus: GuideStatus;
    speedKmh: number;
    headingDeg: number;
    etaMinutes: number;
    reportedAt: string;
    progressPct: number;
    tripPhase: TripPhase;
  };
}

export interface SimulatorOptions {
  routeId: string;
  waypoints: RouteWaypoint[];
  departureId: string;
  /** Guide status before the first tick completes (configurable lead-in). */
  startDelayMs?: number;
  /** Constant cruise speed used for progress + ETA (km/h). */
  speedKmh?: number;
  /** Accelerated demo mode: progress advances `speedMultiplier`x real time. */
  speedMultiplier?: number;
}

export type SimulatorEvent = PickupLocationEvent | TripPhaseEvent;
export type EventSink = (event: SimulatorEvent) => void | Promise<void>;

/**
 * Stateful route runner. Progress is a pure function of elapsed (virtual)
 * time, so tests can drive it deterministically via tickAt().
 * Guide lifecycle: NOT_STARTED (during startDelay) -> EN_ROUTE -> ARRIVED.
 */
export class GpsSimulator {
  private readonly totalLengthM: number;
  private readonly speedKmh: number;
  private readonly ticks: PickupLocationEvent[] = [];
  private arrivedTicks = 0;
  private pausedFlag = false;

  pause(): void {
    this.pausedFlag = true;
  }

  resume(): void {
    this.pausedFlag = false;
  }

  get isPaused(): boolean {
    return this.pausedFlag;
  }

  constructor(private readonly opts: SimulatorOptions) {
    if (opts.waypoints.length < 2) throw new Error('route needs at least 2 waypoints');
    this.totalLengthM = routeLengthM(opts.waypoints);
    this.speedKmh = opts.speedKmh ?? 20;
  }

  /** Total virtual traversal time in ms at the configured speed. */
  totalDurationMs(): number {
    const mPerMs = (this.speedKmh * 1000) / 3_600_000;
    return this.totalLengthM / mPerMs;
  }

  /** Event for virtual elapsed time `elapsedMs` (already accelerated by caller). */
  tickAt(elapsedMs: number, now = new Date()): PickupLocationEvent {
    const startDelay = this.opts.startDelayMs ?? 0;
    const travelMs = Math.max(0, elapsedMs - startDelay);
    const fraction = Math.min(1, travelMs / Math.max(1, this.totalDurationMs()));
    const point = interpolateRoute(this.opts.waypoints, fraction);
    const guideStatus: GuideStatus =
      elapsedMs < startDelay ? 'NOT_STARTED' : fraction >= 1 ? 'ARRIVED' : 'EN_ROUTE';
    if (fraction >= 1) this.arrivedTicks += 1;
    const tripPhase: TripPhase =
      guideStatus === 'NOT_STARTED'
        ? 'BOARDING'
        : fraction >= 1
          ? this.arrivedTicks >= 2
            ? 'COMPLETED'
            : 'ARRIVED'
          : fraction >= 0.85
            ? 'APPROACHING'
            : 'CRUISING';
    const event: PickupLocationEvent = {
      id: randomUUID(),
      type: 'pickup.location.updated',
      version: 1,
      key: this.opts.departureId,
      occurredAt: now.toISOString(),
      payload: {
        departureId: this.opts.departureId,
        lat: point.lat,
        lng: point.lng,
        guideStatus,
        speedKmh: guideStatus === 'ARRIVED' ? 0 : this.speedKmh,
        headingDeg: point.headingDeg,
        etaMinutes:
          guideStatus === 'ARRIVED' ? 0 : etaMinutes(this.totalLengthM - point.distanceM, this.speedKmh),
        reportedAt: now.toISOString(),
        progressPct: Math.round(fraction * 1000) / 10,
        tripPhase,
      },
    };
    this.ticks.push(event);
    return event;
  }

  get tickCount(): number {
    return this.ticks.length;
  }

  /**
   * Emit every `tickMs` (default 3000) until `maxTicks` or ARRIVED+1 tick.
   * In accelerated mode virtual elapsed advances faster than wall clock.
   */
  async run(
    sink: EventSink,
    opts: { tickMs?: number; maxTicks?: number; startedAt?: number } = {},
  ): Promise<{ ticks: number; finalStatus: GuideStatus }> {
    void opts.startedAt;
    const tickMs = opts.tickMs ?? 3000;
    const multiplier = this.opts.speedMultiplier ?? 1;
    let count = 0;
    let virtualMs = 0;
    let lastPhase: TripPhase | null = null;
    for (;;) {
      if (this.pausedFlag) {
        await new Promise((r) => setTimeout(r, 200));
        continue;
      }
      const event = this.tickAt(virtualMs);
      await sink(event);
      count += 1;
      const phase = event.payload.tripPhase;
      if (phase !== lastPhase) {
        await sink({
          id: randomUUID(),
          type: 'trip.phase.changed',
          version: 1,
          key: this.opts.departureId,
          occurredAt: new Date().toISOString(),
          payload: {
            departureId: this.opts.departureId,
            previousPhase: lastPhase,
            phase,
            progressPct: event.payload.progressPct,
          },
        });
        lastPhase = phase;
      }
      if (opts.maxTicks !== undefined && count >= opts.maxTicks) break;
      if (phase === 'COMPLETED') break;
      virtualMs += tickMs * multiplier;
      await new Promise((r) => setTimeout(r, tickMs));
    }
    return { ticks: count, finalStatus: this.ticks[this.ticks.length - 1].payload.guideStatus };
  }
}
