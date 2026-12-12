/**
 * Generated-style TypeScript types for the Stage 0 proposal contracts.
 * Source of truth: ../openapi.yaml, ../events.schema.json,
 * ../risk-thresholds.schema.json, ../agent-decision.schema.json.
 * PROPOSAL pending owner approval (docs/contract-requests.md). Do not import
 * from application code until contracts-v1 is tagged.
 */

export type Role = 'tourist' | 'guide' | 'admin';
export type LanguageCode = 'en' | 'ml' | 'hi' | 'fr';
export type TourCategory = 'BOAT' | 'HIKE' | 'CITY_WALK';
export type DepartureStatus = 'SCHEDULED' | 'AT_RISK' | 'CANCELLED' | 'DEPARTED' | 'COMPLETED';
export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'CHECKED_IN' | 'CANCELLED' | 'RESCHEDULED' | 'REFUNDED';
export type GuideStatus = 'NOT_STARTED' | 'EN_ROUTE' | 'ARRIVED';
export type AgentMode = 'GEMINI' | 'SIMULATION';
export type DecisionAction = 'RECOMMENDED' | 'EXECUTED' | 'OVERRIDDEN';
export type TicketStatus = 'ACTIVE' | 'USED' | 'REVOKED' | 'EXPIRED';
export type CheckinOutcome = 'VALID' | 'ALREADY_USED' | 'EXPIRED' | 'INVALID_SIGNATURE' | 'WRONG_DEPARTURE' | 'CANCELLED_DEPARTURE';

export interface ErrorEnvelope {
  error: { code: string; message: string; details?: Record<string, unknown> };
}

export interface User {
  id: string;
  email: string;
  fullName?: string;
  role: Role;
}

export interface PickupPoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
  instructions?: string;
}

export interface Departure {
  id: string;
  tourId: string;
  guideId: string | null;
  guideName: string | null;
  startsAt: string;
  endsAt: string;
  language: LanguageCode;
  capacity: number;
  seatsRemaining: number;
  status: DepartureStatus;
  guideStatus: GuideStatus;
  guideArrivedAt: string | null;
  pickupPoint: PickupPoint;
}

export interface TourSummary {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: TourCategory;
  locationName: string;
  languages: LanguageCode[];
  priceInr: number;
  durationMins: number;
  coverPhotoUrl: string;
  avgRating: number;
  departures: Departure[];
}

export interface Ticket {
  ticketId: string;
  departureId: string;
  bookingId: string;
  qrPayload: string;
  expiresAt: string;
  status: TicketStatus;
}

export interface Booking {
  id: string;
  departureId: string;
  userId: string;
  seats: number;
  totalInr: number;
  currency: string;
  status: BookingStatus;
  idempotencyKey: string;
  ticket: Ticket | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateBookingRequest {
  departureId: string;
  seats: number;
  paymentMethod?: 'MOCK_UPI' | 'MOCK_CARD';
}

export interface RescheduleBookingRequest {
  targetDepartureId: string;
  reason?: string;
}

export interface VerifyTicketRequest {
  qrPayload: string;
  departureId?: string;
}

export interface VerifyTicketResponse {
  valid: boolean;
  outcome: CheckinOutcome;
  ticketId: string | null;
  bookingId: string | null;
  seats: number | null;
}

export interface GuideDeparture {
  departureId: string;
  tourId: string;
  tourTitle: string;
  startsAt: string;
  guideStatus: GuideStatus;
  pickupPoint: PickupPoint;
  manifestCount: number;
}

export interface ManifestEntry {
  bookingId: string;
  guestName: string;
  seats: number;
  status: BookingStatus;
  checkedIn: boolean;
}

export interface AgentToolCall {
  tool: 'get_forecast' | 'get_marine' | 'evaluate_risk' | 'check_alternatives' | 'cancel_departure';
  input: Record<string, unknown>;
  output: Record<string, unknown>;
}

export interface AgentDecision {
  decisionId: string;
  departureId: string;
  agentMode: AgentMode;
  decisionAction: DecisionAction;
  riskScore: number;
  riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  hardThresholdBreached: boolean;
  breachedRules: string[];
  recommendedAction: 'PROCEED' | 'MONITOR' | 'CANCEL';
  confidence: number;
  rationale: string;
  toolCalls: AgentToolCall[];
  overrideBy: string | null;
  overrideReason: string | null;
  createdAt: string;
}

export interface Alert {
  id: string;
  type: 'MISSING_GUIDE' | 'WEATHER_RISK' | 'LEGACY_DEAD_LETTER';
  departureId: string | null;
  severity: 'WARN' | 'CRITICAL';
  message: string;
  acknowledged: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorRole: Role;
  action: string;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface LegacyImport {
  id: string;
  fileName: string;
  sha256: string;
  status: 'PENDING' | 'COMPLETED' | 'FAILED' | 'DUPLICATE_SKIPPED';
  rowsTotal: number;
  rowsImported: number;
  rowsFailed: number;
  importedAt: string | null;
}

export interface Notification {
  id: string;
  userId: string;
  bookingId: string | null;
  channel: 'IN_APP' | 'MOCK_SMS' | 'MOCK_PUSH';
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

export interface PickupSnapshot {
  departureId: string;
  guideStatus: GuideStatus;
  pickupPoint: PickupPoint;
  lastReportedLocation: { lat: number; lng: number; headingDeg: number; speedKmh: number; reportedAt: string } | null;
  confirmedArrivalAt: string | null;
  etaMinutes: number | null;
  updatedAt: string;
}

/** Event envelope { id, type, version, key, occurredAt, payload }. */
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
  | 'weather.decision.recorded';

export interface EventEnvelope<TPayload extends object = Record<string, unknown>> {
  id: string;
  type: DomainEventType;
  version: number;
  key: string;
  occurredAt: string;
  payload: TPayload;
}

export interface SeatBookedPayload { bookingId: string; departureId: string; seatsReserved: number; seatsRemaining: number; source: 'WEB' | 'LEGACY_CSV' }
export interface BookingConfirmedPayload { bookingId: string; departureId: string; userId: string; ticketId: string; seats: number; totalInr: number; paymentRef: string }
export interface BookingCancelledPayload { bookingId: string; departureId: string; reason: string; refundInr: number }
export interface DepartureCancelledPayload { departureId: string; reason: string; triggeredBy: 'WEATHER_AI_AUTO' | 'WEATHER_AI_SIMULATION' | 'ADMIN_OVERRIDE' | 'ADMIN_MANUAL'; aiDecisionId: string | null; affectedBookingIds: string[] }
export interface TourStatusChangedPayload { departureId: string; previousStatus: DepartureStatus; newStatus: DepartureStatus; guideStatus: GuideStatus; changedBy: string }
export interface GuideArrivedPayload { departureId: string; guideId: string; arrivedAt: string; lat: number; lng: number }
export interface PickupLocationUpdatedPayload { departureId: string; lat: number; lng: number; guideStatus: GuideStatus; speedKmh: number; headingDeg: number; etaMinutes: number; reportedAt: string }
export interface TicketCheckedInPayload { ticketId: string; departureId: string; bookingId: string; guideId: string; checkedInAt: string }
export interface AlertMissingGuidePayload { departureId: string; tourTitle: string; startsAt: string; alertedAt: string }
export interface WeatherDecisionRecordedPayload { decisionId: string; departureId: string; agentMode: AgentMode; decisionAction: DecisionAction; riskScore: number; recommendedAction: 'PROCEED' | 'MONITOR' | 'CANCEL' }

export type DomainEvent =
  | EventEnvelope<SeatBookedPayload>
  | EventEnvelope<BookingConfirmedPayload>
  | EventEnvelope<BookingCancelledPayload>
  | EventEnvelope<DepartureCancelledPayload>
  | EventEnvelope<TourStatusChangedPayload>
  | EventEnvelope<GuideArrivedPayload>
  | EventEnvelope<PickupLocationUpdatedPayload>
  | EventEnvelope<TicketCheckedInPayload>
  | EventEnvelope<AlertMissingGuidePayload>
  | EventEnvelope<WeatherDecisionRecordedPayload>;

export type WeatherScenario = 'RAIN' | 'HIGH_WIND' | 'ROUGH_SEA' | 'CLEAR';

export interface TourTypeThresholds {
  hardCancel: { rainMmPerHr: number | null; windKnots: number | null; waveHeightM: number | null; thunderstorm: boolean };
  monitor: { rainMmPerHr: number | null; windKnots: number | null; waveHeightM: number | null };
  policyAutoCancel: boolean;
  weights?: { rain: number; wind: number; wave: number; thunderstorm: number };
}

export interface RiskThresholdConfig {
  version: number;
  tourTypes: { boat: TourTypeThresholds; hike: TourTypeThresholds; city_walk: TourTypeThresholds };
}
