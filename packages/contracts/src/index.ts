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
  | 'weather.decision.recorded'
  | 'departure.health.changed'
  | 'waitlist.offer.created'
  | 'waitlist.offer.accepted'
  | 'guide.replacement.recommended'
  | 'guide.replacement.approved'
  | 'checkin.synced';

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
  | EventEnvelope<WeatherDecisionRecordedPayload>
  | EventEnvelope<DepartureHealthChangedPayload>
  | EventEnvelope<WaitlistOfferCreatedPayload>
  | EventEnvelope<WaitlistOfferAcceptedPayload>
  | EventEnvelope<GuideReplacementRecommendedPayload>
  | EventEnvelope<GuideReplacementApprovedPayload>
  | EventEnvelope<CheckinSyncedPayload>;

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

/** ---- Stage 0b v2 additions (F1-F9) ---- */

export type HealthLevel = 'GO' | 'WATCH' | 'AT_RISK';

export interface HealthFactor {
  key: string;
  label: string;
  value: number | null;
  contribution: number;
}

export interface OutlookPoint {
  at: string;
  rainMmPerHr?: number;
  windKnots?: number;
  waveHeightM: number | null;
  riskScore: number;
}

export interface DepartureHealth {
  departureId: string;
  tourId?: string;
  score: number;
  level: HealthLevel;
  factors: HealthFactor[];
  source: 'LIVE' | 'FIXTURE';
  forecastWindowHours: number;
  outlook48h: OutlookPoint[];
  computedAt: string;
}

export interface WeatherGuardPreference {
  bookingId: string;
  userId: string;
  fallback: 'RESCHEDULE' | 'REFUND';
  preferredDepartureId: string | null;
  updatedAt: string;
}

export interface SetWeatherGuardPreferenceRequest {
  fallback: 'RESCHEDULE' | 'REFUND';
  preferredDepartureId?: string;
}

export interface DecisionReceipt {
  decisionId: string;
  departureId: string;
  prevHash: string;
  hash: string;
  canonicalRow: Record<string, unknown>;
  agentMode: AgentMode;
  decisionAction: DecisionAction | null;
  riskScore: number;
  recommendedAction: 'PROCEED' | 'MONITOR' | 'CANCEL';
  confidence: number;
  rationale: string;
  createdAt: string;
  chainValid: boolean;
}

export interface VerifyChainResponse {
  valid: boolean;
  entriesChecked: number;
  brokenAtDecisionId: string | null;
  recomputedTipHash: string | null;
}

export interface ConciergeQueryRequest {
  query: string;
  language?: LanguageCode;
}

export interface ConciergeToolCall {
  tool: 'search_tours' | 'get_health_score';
  input: Record<string, unknown>;
  output: Record<string, unknown>;
}

export interface ConciergeQueryResponse {
  reply: string;
  explanation: string;
  agentMode: AgentMode;
  modelName: string | null;
  structuredFilters: {
    category?: TourCategory;
    language?: LanguageCode;
    date?: string;
    sameDay?: boolean;
    maxPriceInr?: number;
  };
  recommendedTours: TourSummary[];
  toolCalls: ConciergeToolCall[];
}

export type WaitlistEntryStatus = 'WAITING' | 'OFFERED' | 'ACCEPTED' | 'EXPIRED' | 'LEFT';

export interface WaitlistEntry {
  id: string;
  departureId: string;
  userId: string;
  seats: number;
  status: WaitlistEntryStatus;
  position: number | null;
  createdAt: string;
}

export interface JoinWaitlistRequest {
  departureId: string;
  seats: number;
}

export interface WaitlistOffer {
  id: string;
  entryId: string;
  departureId: string;
  seats: number;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED';
  expiresAt: string;
  createdAt: string;
}

export interface RecoveryMetrics {
  retainedRevenuePct: number;
  seatsRefilled: number;
  refundsAvoidedInr: number;
  refundsIssuedInr: number;
  cancellations: number;
  waitlistEntries: WaitlistEntry[];
  computedAt: string;
}

export interface GuideReplacement {
  recommendationId: string;
  departureId: string;
  guideId: string;
  guideName: string;
  languages: LanguageCode[];
  matchScore: number;
  reason: string;
  status: 'RECOMMENDED' | 'APPROVED' | 'REJECTED';
  createdAt: string;
}

export interface OfflineManifestTicket {
  ticketId: string;
  bookingId: string;
  seats: number;
  guestName?: string;
}

export interface OfflineManifestDeparture {
  departureId: string;
  tourTitle: string;
  startsAt: string;
  pickupPoint?: PickupPoint;
  tickets: OfflineManifestTicket[];
}

export interface OfflineBundle {
  guideId: string;
  expiresAt: string;
  publicKeyPem: string;
  keyId: string;
  algorithm: string;
  manifest: OfflineManifestDeparture[];
}

export interface PublicKeyResponse {
  publicKeyPem: string;
  keyId: string;
  algorithm: string;
}

export interface CheckinSyncEntry {
  ticketId: string;
  departureId: string;
  checkedInAt: string;
  kid: string;
  signature: string;
}

export interface CheckinSyncRequest {
  deviceId: string;
  entries: CheckinSyncEntry[];
}

export type CheckinSyncOutcome = 'ACCEPTED' | 'DUPLICATE' | 'INVALID_SIGNATURE' | 'EXPIRED' | 'UNKNOWN_TICKET';

export interface CheckinSyncResult {
  ticketId: string;
  outcome: CheckinSyncOutcome;
  message?: string;
}

export interface CheckinSyncResponse {
  results: CheckinSyncResult[];
  syncedAt: string;
}

export interface ShareLink {
  shareToken: string;
  bookingId: string;
  departureId: string;
  expiresAt: string;
  url: string;
}

export interface PickupShareStatus {
  departureId: string;
  tourTitle: string;
  startsAt: string;
  guideStatus: GuideStatus;
  pickupPoint: PickupPoint;
  etaMinutes: number | null;
  statusLabel: string;
  expiresAt: string;
}

export interface DepartureHealthChangedPayload { departureId: string; previousLevel: HealthLevel | null; newLevel: HealthLevel; score: number; source: 'LIVE' | 'FIXTURE' }
export interface WaitlistOfferCreatedPayload { offerId: string; entryId: string; departureId: string; seats: number; expiresAt: string }
export interface WaitlistOfferAcceptedPayload { offerId: string; entryId: string; departureId: string; acceptedAt: string }
export interface GuideReplacementRecommendedPayload { recommendationId: string; departureId: string; guideId: string; matchScore: number }
export interface GuideReplacementApprovedPayload { recommendationId: string; departureId: string; guideId: string; approvedBy: string; approvedAt: string }
export interface CheckinSyncedPayload { deviceId: string; acceptedCount: number; duplicateCount: number; invalidCount: number; syncedAt: string }
