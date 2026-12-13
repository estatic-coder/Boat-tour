export type Role = 'TOURIST' | 'GUIDE' | 'ADMIN';
export type LanguageCode = 'en' | 'ml' | 'hi' | 'fr';
export type TourCategory = 'BOAT' | 'HIKE' | 'CITY_WALK';
export type DepartureStatus =
  | 'SCHEDULED'
  | 'BOARDING'
  | 'EN_ROUTE'
  | 'ARRIVED'
  | 'COMPLETED'
  | 'CANCELLED';
export type PickupStatus = 'NOT_STARTED' | 'EN_ROUTE' | 'ARRIVED';
export type BookingStatus =
  | 'PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'CANCELLED'
  | 'RESCHEDULED'
  | 'REFUNDED'
  | 'CHECKED_IN';
export type TicketStatus = 'ACTIVE' | 'USED' | 'REVOKED' | 'EXPIRED';
export type CheckinOutcome =
  | 'VALID'
  | 'ALREADY_USED'
  | 'EXPIRED'
  | 'INVALID_SIGNATURE'
  | 'WRONG_DEPARTURE'
  | 'CANCELLED_DEPARTURE';

export type DomainEventType =
  | 'seat.booked'
  | 'booking.confirmed'
  | 'booking.cancelled'
  | 'departure.cancelled'
  | 'tour.status.changed'
  | 'guide.arrived'
  | 'pickup.location.updated'
  | 'ticket.checked_in'
  | 'alert.missing_guide'
  | 'weather.decision.recorded'
  | 'departure.health.changed'
  | 'waitlist.offer.created'
  | 'waitlist.offer.accepted'
  | 'guide.replacement.recommended'
  | 'guide.replacement.approved'
  | 'checkin.synced'
  | 'boat.approaching'
  | 'voice.campaign.started'
  | 'voice.call.status.changed'
  | 'voice.call.response.received'
  | 'voice.campaign.completed'
  | 'trip.phase.changed';

export interface EventEnvelope<T = Record<string, unknown>> {
  eventId: string;
  eventType: DomainEventType;
  schemaVersion: '1.0';
  occurredAt: string;
  producer: 'catalog-booking' | 'tracking-ops' | 'weather-ai' | 'legacy-sync';
  correlationId: string;
  aggregateId: string;
  payload: T;
}

export interface RouteWaypoint {
  lat: number;
  lng: number;
  label: string;
}

export interface DepartureSummary {
  id: string;
  tourId: string;
  guideId: string;
  guideName: string;
  startsAt: string;
  endsAt: string;
  language: LanguageCode;
  capacity: number;
  seatsRemaining: number;
  status: DepartureStatus;
  pickupStatus: PickupStatus;
  guideArrivedAt: string | null;
  missingGuideAlerted: boolean;
}

export interface TourSummary {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: TourCategory;
  locationName: string;
  pickupPointName: string;
  pickupLat: number;
  pickupLng: number;
  languages: LanguageCode[];
  priceInr: number;
  durationMins: number;
  coverPhotoUrl: string;
  avgRating: number;
  departures: DepartureSummary[];
}

export interface QrTicketDto {
  ticketId: string;
  departureId: string;
  qrPayload: string;
  expiresAt: string;
  status: TicketStatus;
}

export interface BookingResponse {
  id: string;
  departureId: string;
  userId: string;
  seats: number;
  totalInr: number;
  status: BookingStatus;
  tourTitle?: string;
  startsAt?: string;
  language?: LanguageCode;
  pickupPointName?: string;
  departureStatus?: DepartureStatus;
  ticket: QrTicketDto | null;
}

export interface PickupSnapshot {
  departureId: string;
  pickupStatus: PickupStatus;
  pickupPoint: {
    lat: number;
    lng: number;
    label: string;
  };
  lastReportedLocation: {
    lat: number;
    lng: number;
    headingDeg: number;
    speedKmh: number;
    reportedAt: string;
  } | null;
  confirmedArrivalAt: string | null;
  etaMinutes: number | null;
  routeWaypoints: RouteWaypoint[];
  updatedAt: string;
}

export interface WeatherForecast {
  source: 'OPEN_METEO' | 'FIXTURE';
  locationName: string;
  timestamp: string;
  rainMmPerHr: number;
  windSpeedKnots: number;
  waveHeightMeters: number | null;
  thunderstormRisk: boolean;
  visibilityKm: number;
  temperatureC: number;
  summary: string;
}

export interface RiskEvaluation {
  departureId: string;
  category: TourCategory;
  riskScore: number;
  riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  hardThresholdBreached: boolean;
  policyAutoCancel: boolean;
  breachedRules: string[];
  forecast: WeatherForecast;
}

export interface WeatherEvaluationResponse {
  decisionId: string;
  departureId: string;
  agentMode: 'GEMINI' | 'SIMULATION';
  modelName: string;
  recommendedAction: 'PROCEED' | 'MONITOR' | 'CANCEL';
  executedAction: 'NONE' | 'CANCELLED';
  confidence: number;
  riskScore: number;
  rationale: string;
  toolTrace: Array<{
    tool: string;
    input: Record<string, unknown>;
    output: Record<string, unknown>;
  }>;
  adminOverrideAction?: string | null;
  createdAt: string;
}

export interface AlternativeDeparture {
  departureId: string;
  tourId: string;
  tourTitle: string;
  category: TourCategory;
  locationName: string;
  startsAt: string;
  language: LanguageCode;
  seatsRemaining: number;
  priceInr: number;
  matchScore: number;
  reason: string;
}

export type DemoScenario =
  | 'RESET_DEMO'
  | 'START_PICKUP_BUS'
  | 'MARK_PICKUP_ARRIVED'
  | 'INJECT_ALLEPPEY_RAIN'
  | 'ADVANCE_CLOCK_MISSING_GUIDE'
  | 'RUN_LEGACY_CSV_SYNC';
