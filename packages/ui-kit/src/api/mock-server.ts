import {
  ALLEPPEY_PICKUP_ROUTE,
  DEMO_CREDENTIALS,
  DEMO_IDS,
  MUNNAR_PICKUP_ROUTE,
  TRIVANDRUM_PICKUP_ROUTE,
  type AlternativeDeparture,
  type BookingResponse,
  type CheckinOutcome,
  type DemoScenario,
  type LanguageCode,
  type PickupSnapshot,
  type Role,
  type TourCategory,
  type TourSummary,
  type WeatherEvaluationResponse,
} from '@excursions/shared-types';

import { CONTRACT_FIXTURES } from './fixtures.generated.js';
import { DESTINATION_ARTWORK } from '../assets/destinations.js';
import { maskPhoneNumber } from '../v2-1-components.js';
import type {
  CallResponse,
  GuideAlertsSummaryDto,
  IncomingCallPreviewDto,
  VoiceCampaignCallRowDto,
  VoiceCampaignDto,
  VoicePreferencesDto,
} from './v2-1-types.js';

const toursFixture = CONTRACT_FIXTURES.toursSearch;
const weatherDecisionFixture = CONTRACT_FIXTURES.weatherDecision;
const alertsFixture = CONTRACT_FIXTURES.alerts;
const auditLogsFixture = CONTRACT_FIXTURES.auditLogs;
const legacyImportsFixture = CONTRACT_FIXTURES.legacyImports;
const notificationsFixture = CONTRACT_FIXTURES.notifications;
const streamPickupFixture = CONTRACT_FIXTURES.streamPickupEvent;

export interface MockUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
}

export interface MockSmsEmailEntry {
  id: string;
  channel: 'MOCK_SMS' | 'MOCK_EMAIL' | 'IN_APP';
  recipient: string;
  subject: string;
  body: string;
  sentAt: string;
}

type WeatherScenarioKind = 'RAIN' | 'HIGH_WIND' | 'ROUGH_SEA' | 'CLEAR';

interface MockState {
  tours: TourSummary[];
  bookings: BookingResponse[];
  reviewsByTour: Record<string, Array<{ authorDisplay: string; rating: number; comment: string; createdAt: string }>>;
  pickups: Record<string, PickupSnapshot>;
  gpsStepIndex: Record<string, number>;
  decisions: any[];
  alerts: any[];
  auditLogs: any[];
  notifications: any[];
  sinkMessages: MockSmsEmailEntry[];
  legacyFiles: any[];
  legacyDeadLetters: any[];
  idempotencyCache: Record<string, BookingResponse>;
  usedTickets: Set<string>;
  clockOffsetMins: number;
  gpsTimers: Record<string, ReturnType<typeof setInterval>>;
  gpsListeners: Record<string, Set<(snap: PickupSnapshot) => void>>;
  weatherGuards: Record<string, { bookingId: string; userId: string; fallback: 'RESCHEDULE' | 'REFUND'; preferredDepartureId?: string | null; updatedAt: string }>;
  waitlistEntries: any[];
  waitlistOffers: any[];
  guideReplacements: any[];
  shareLinks: Record<string, { shareToken: string; bookingId: string; departureId: string; expiresAt: string; url: string }>;
  recoveryMetrics: { retainedRevenuePct: number; seatsRefilled: number; refundsAvoidedInr: number; refundsIssuedInr: number; cancellations: number };
  voicePreferences: Record<string, VoicePreferencesDto>;
  voiceCampaigns: VoiceCampaignDto[];
  incomingCall: IncomingCallPreviewDto | null;
  voiceListeners: Set<() => void>;
  graceGrantedCalls: Set<string>;
}

function makeMockQrToken(ticketId: string, departureId: string, expEpoch: number): string {
  const obj = { t: ticketId, d: departureId, exp: expEpoch, n: ticketId.slice(0, 8), s: 'mock_hmac_sig_valid_demo' };
  return btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function buildInitialState(): MockState {
  const baseNow = Date.now();
  const hr = 3600_000;
  const fixtureTour = (toursFixture as any[])[0];

  const tours: TourSummary[] = [
    {
      id: DEMO_IDS.tours.alleppeyBoat,
      slug: 'alleppey-sunrise-backwater-boat',
      title: fixtureTour?.title ?? 'Alleppey Sunrise Backwater Canoe & Kettuvallam Tour',
      description:
        fixtureTour?.description ??
        'Shikara ride through Alleppey canals and paddy fields with a licensed local guide.',
      category: 'BOAT',
      locationName: 'Alleppey Backwaters, Kerala',
      pickupPointName: 'Finishing Point Jetty (Pickup)',
      pickupLat: 9.5009,
      pickupLng: 76.3435,
      languages: ['en', 'ml', 'hi', 'fr'],
      priceInr: 1850,
      durationMins: 180,
      coverPhotoUrl: DESTINATION_ARTWORK.alleppey,
      avgRating: 4.8,
      departures: [
        {
          id: DEMO_IDS.departures.alleppeyMorning,
          tourId: DEMO_IDS.tours.alleppeyBoat,
          guideId: DEMO_IDS.guides.arjun,
          guideName: 'Arjun Menon',
          startsAt: new Date(baseNow + 2 * hr).toISOString(),
          endsAt: new Date(baseNow + 5 * hr).toISOString(),
          language: 'en',
          capacity: 12,
          seatsRemaining: 3,
          status: 'SCHEDULED',
          pickupStatus: 'NOT_STARTED',
          guideArrivedAt: null,
          missingGuideAlerted: false,
        },
        {
          id: DEMO_IDS.departures.alleppeyCoveredAlt,
          tourId: DEMO_IDS.tours.alleppeyBoat,
          guideId: DEMO_IDS.guides.meera,
          guideName: 'Meera Krishnan',
          startsAt: new Date(baseNow + 5.5 * hr).toISOString(),
          endsAt: new Date(baseNow + 8.5 * hr).toISOString(),
          language: 'en',
          capacity: 14,
          seatsRemaining: 8,
          status: 'SCHEDULED',
          pickupStatus: 'NOT_STARTED',
          guideArrivedAt: null,
          missingGuideAlerted: false,
        },
      ],
    },
    {
      id: DEMO_IDS.tours.munnarHike,
      slug: 'munnar-tea-ridge-mist-hike',
      title: 'Munnar Tea Ridge & Shola Cloud-Forest Hike',
      description: 'Guided ridge hike across tea plantations and misty shola viewpoints with local naturalist.',
      category: 'HIKE',
      locationName: 'Munnar Hills, Kerala',
      pickupPointName: 'Rajamalai Base Gate (Pickup)',
      pickupLat: 10.1235,
      pickupLng: 77.0522,
      languages: ['en', 'ml'],
      priceInr: 1400,
      durationMins: 210,
      coverPhotoUrl: DESTINATION_ARTWORK.munnar,
      avgRating: 4.9,
      departures: [
        {
          id: DEMO_IDS.departures.munnarSunrise,
          tourId: DEMO_IDS.tours.munnarHike,
          guideId: DEMO_IDS.guides.meera,
          guideName: 'Meera Krishnan',
          startsAt: new Date(baseNow + 3 * hr).toISOString(),
          endsAt: new Date(baseNow + 6.5 * hr).toISOString(),
          language: 'ml',
          capacity: 10,
          seatsRemaining: 6,
          status: 'SCHEDULED',
          pickupStatus: 'NOT_STARTED',
          guideArrivedAt: new Date(baseNow - 10 * 60_000).toISOString(),
          missingGuideAlerted: false,
        },
      ],
    },
    {
      id: DEMO_IDS.tours.trivandrumWalk,
      slug: 'trivandrum-fort-spice-walk',
      title: 'Trivandrum Heritage Fort & Spice Bazaar Walk',
      description: 'Evening architectural walk through East Fort, Chalai spice market, and coffee taverns.',
      category: 'CITY_WALK',
      locationName: 'Trivandrum Old Fort, Kerala',
      pickupPointName: 'East Fort Heritage Arch (Pickup)',
      pickupLat: 8.4839,
      pickupLng: 76.9462,
      languages: ['en', 'hi', 'fr'],
      priceInr: 950,
      durationMins: 120,
      coverPhotoUrl: DESTINATION_ARTWORK.trivandrum,
      avgRating: 4.7,
      departures: [
        {
          id: DEMO_IDS.departures.trivandrumMissingGuide,
          tourId: DEMO_IDS.tours.trivandrumWalk,
          guideId: DEMO_IDS.guides.arjun,
          guideName: 'Arjun Menon',
          startsAt: new Date(baseNow + 45 * 60_000).toISOString(),
          endsAt: new Date(baseNow + 165 * 60_000).toISOString(),
          language: 'en',
          capacity: 15,
          seatsRemaining: 9,
          status: 'SCHEDULED',
          pickupStatus: 'NOT_STARTED',
          guideArrivedAt: null,
          missingGuideAlerted: false,
        },
        {
          id: DEMO_IDS.departures.trivandrumEvening,
          tourId: DEMO_IDS.tours.trivandrumWalk,
          guideId: DEMO_IDS.guides.jean,
          guideName: 'Jean-Luc Moreau',
          startsAt: new Date(baseNow + 7 * hr).toISOString(),
          endsAt: new Date(baseNow + 9 * hr).toISOString(),
          language: 'fr',
          capacity: 12,
          seatsRemaining: 0, // Demonstrates "Sold out" badge cleanly
          status: 'SCHEDULED',
          pickupStatus: 'NOT_STARTED',
          guideArrivedAt: null,
          missingGuideAlerted: false,
        },
      ],
    },
  ];

  const ticketId1 = '77777777-7777-4777-8777-777777777701';
  const ticketId2 = '77777777-7777-4777-8777-777777777702';
  const exp1 = Math.floor((baseNow + 6 * hr) / 1000);
  const exp2 = Math.floor((baseNow + 7 * hr) / 1000);

  const bookings: BookingResponse[] = [
    {
      id: DEMO_IDS.bookings.ananyaMunnarConfirmed,
      departureId: DEMO_IDS.departures.munnarSunrise,
      userId: DEMO_IDS.users.touristAnanya,
      seats: 1,
      totalInr: 1400,
      status: 'CONFIRMED',
      tourTitle: tours[1].title,
      startsAt: tours[1].departures[0].startsAt,
      language: 'ml',
      pickupPointName: tours[1].pickupPointName,
      departureStatus: 'SCHEDULED',
      ticket: {
        ticketId: ticketId2,
        departureId: DEMO_IDS.departures.munnarSunrise,
        qrPayload: makeMockQrToken(ticketId2, DEMO_IDS.departures.munnarSunrise, exp2),
        expiresAt: new Date(exp2 * 1000).toISOString(),
        status: 'ACTIVE',
      },
    },
    {
      id: DEMO_IDS.bookings.liamAlleppeyConfirmed,
      departureId: DEMO_IDS.departures.alleppeyMorning,
      userId: DEMO_IDS.users.touristLiam,
      seats: 2,
      totalInr: 3700,
      status: 'CONFIRMED',
      tourTitle: tours[0].title,
      startsAt: tours[0].departures[0].startsAt,
      language: 'en',
      pickupPointName: tours[0].pickupPointName,
      departureStatus: 'SCHEDULED',
      ticket: {
        ticketId: ticketId1,
        departureId: DEMO_IDS.departures.alleppeyMorning,
        qrPayload: makeMockQrToken(ticketId1, DEMO_IDS.departures.alleppeyMorning, exp1),
        expiresAt: new Date(exp1 * 1000).toISOString(),
        status: 'ACTIVE',
      },
    },
  ];

  const pickups: Record<string, PickupSnapshot> = {
    [DEMO_IDS.departures.alleppeyMorning]: {
      departureId: DEMO_IDS.departures.alleppeyMorning,
      pickupStatus: 'NOT_STARTED',
      pickupPoint: { lat: 9.5009, lng: 76.3435, label: 'Finishing Point Jetty (Pickup)' },
      lastReportedLocation: null,
      confirmedArrivalAt: null,
      etaMinutes: null,
      routeWaypoints: ALLEPPEY_PICKUP_ROUTE,
      updatedAt: new Date().toISOString(),
    },
    [DEMO_IDS.departures.alleppeyCoveredAlt]: {
      departureId: DEMO_IDS.departures.alleppeyCoveredAlt,
      pickupStatus: 'NOT_STARTED',
      pickupPoint: { lat: 9.5009, lng: 76.3435, label: 'Finishing Point Jetty (Pickup)' },
      lastReportedLocation: null,
      confirmedArrivalAt: null,
      etaMinutes: null,
      routeWaypoints: ALLEPPEY_PICKUP_ROUTE,
      updatedAt: new Date().toISOString(),
    },
    [DEMO_IDS.departures.munnarSunrise]: {
      departureId: DEMO_IDS.departures.munnarSunrise,
      pickupStatus: 'ARRIVED',
      pickupPoint: { lat: 10.1235, lng: 77.0522, label: 'Rajamalai Base Gate (Pickup)' },
      lastReportedLocation: {
        lat: 10.1235,
        lng: 77.0522,
        headingDeg: 45,
        speedKmh: 0,
        reportedAt: new Date(baseNow - 10 * 60_000).toISOString(),
      },
      confirmedArrivalAt: new Date(baseNow - 10 * 60_000).toISOString(),
      etaMinutes: 0,
      routeWaypoints: MUNNAR_PICKUP_ROUTE,
      updatedAt: new Date().toISOString(),
    },
    [DEMO_IDS.departures.trivandrumMissingGuide]: {
      departureId: DEMO_IDS.departures.trivandrumMissingGuide,
      pickupStatus: 'NOT_STARTED',
      pickupPoint: { lat: 8.4839, lng: 76.9462, label: 'East Fort Heritage Arch (Pickup)' },
      lastReportedLocation: null,
      confirmedArrivalAt: null,
      etaMinutes: null,
      routeWaypoints: TRIVANDRUM_PICKUP_ROUTE,
      updatedAt: new Date().toISOString(),
    },
  };

  const baseDecision = weatherDecisionFixture as any;
  const decisions = [
    {
      id: 'dec-munnar-soft',
      departure_id: DEMO_IDS.departures.munnarSunrise,
      tour_title: tours[1].title,
      agent_mode: 'SIMULATION',
      model_name: 'deterministic-sim-v1',
      recommended_action: 'MONITOR',
      executed_action: 'NONE',
      decision_action: 'RECOMMENDED',
      confidence: 0.58,
      rationale:
        'SIMULATION: Moderate mist (7.5 mm/h) and 21 kt ridge gusts at Munnar. Below hard cancel threshold; recommend-only for Admin review.',
      weather_snapshot: {
        source: 'FIXTURE',
        rainMmPerHr: 7.5,
        windSpeedKnots: 21,
        waveHeightMeters: null,
        visibilityKm: 2.4,
      },
      risk_evaluation: {
        riskScore: 66,
        riskLevel: 'HIGH',
        hardThresholdBreached: false,
        breachedRules: ['SOFT_RAIN (7.5 >= 7)', 'SOFT_WIND (21 >= 20)', 'SOFT_REDUCED_VISIBILITY (2.4 km)'],
      },
      tool_calls: baseDecision.toolCalls ?? [],
      admin_override_action: null,
      created_at: new Date().toISOString(),
    },
  ];

  const legacyFiles = (legacyImportsFixture as any[]).map((f) => ({
    id: f.id,
    filename: f.fileName,
    sha256: f.sha256,
    rows_total: f.rowsTotal,
    rows_imported: f.rowsImported,
    rows_failed: f.rowsFailed,
    imported_at: f.importedAt,
  }));

  return {
    tours,
    bookings,
    reviewsByTour: {
      [DEMO_IDS.tours.alleppeyBoat]: [
        {
          authorDisplay: 'Liam M.',
          rating: 5,
          comment: 'Live pickup pin showed our boat shuttle arriving 4 minutes early!',
          createdAt: new Date().toISOString(),
        },
        {
          authorDisplay: 'Sana R.',
          rating: 5,
          comment: 'Instant QR boarding and calm backwater canals at sunrise.',
          createdAt: new Date().toISOString(),
        },
      ],
      [DEMO_IDS.tours.munnarHike]: [
        {
          authorDisplay: 'Ananya N.',
          rating: 5,
          comment: 'Meera pointed out endemic Nilgiri birds and tea history.',
          createdAt: new Date().toISOString(),
        },
      ],
      [DEMO_IDS.tours.trivandrumWalk]: [
        {
          authorDisplay: 'Claire D.',
          rating: 5,
          comment: 'Chalai spice alleys and filter coffee stop were unforgettable.',
          createdAt: new Date().toISOString(),
        },
      ],
    },
    pickups,
    gpsStepIndex: {},
    decisions,
    alerts: (alertsFixture as any[]).map((a) => ({
      id: a.id,
      departure_id: a.departureId,
      alert_type: a.type,
      severity: a.severity,
      message: a.message,
      created_at: a.createdAt,
    })),
    auditLogs: (auditLogsFixture as any[]).map((l) => ({
      id: l.id,
      actor_role: l.actorRole.toUpperCase(),
      action: l.action,
      target_type: l.targetType,
      target_id: l.targetId,
      created_at: l.createdAt,
    })),
    notifications: [...(notificationsFixture as any[])],
    sinkMessages: [
      {
        id: 'sink-init-1',
        channel: 'MOCK_EMAIL',
        recipient: 'ananya@demo.test',
        subject: 'Booking Confirmed — Munnar Tea Ridge Hike',
        body: 'Your HMAC QR pass is ready for Rajamalai Base Gate pickup.',
        sentAt: new Date().toISOString(),
      },
    ],
    legacyFiles,
    legacyDeadLetters: [
      {
        id: 'dl-init-1',
        filename: 'sample_java_export.csv',
        row_number: 4,
        error_reason: 'seats: Number must be greater than or equal to 1 (received -2)',
      },
    ],
    idempotencyCache: {},
    usedTickets: new Set<string>(),
    clockOffsetMins: 0,
    gpsTimers: {},
    gpsListeners: {},
    weatherGuards: {
      [DEMO_IDS.bookings.ananyaMunnarConfirmed]: {
        bookingId: DEMO_IDS.bookings.ananyaMunnarConfirmed,
        userId: DEMO_IDS.users.touristAnanya,
        fallback: 'RESCHEDULE',
        preferredDepartureId: DEMO_IDS.departures.alleppeyCoveredAlt,
        updatedAt: new Date().toISOString(),
      },
    },
    waitlistEntries: [...(CONTRACT_FIXTURES.recoveryMetrics.waitlistEntries ?? [])],
    waitlistOffers: [...(CONTRACT_FIXTURES.waitlistOffers ?? [])],
    guideReplacements: [...(CONTRACT_FIXTURES.guideReplacements ?? [])],
    shareLinks: {
      'share-demo-token-not-a-secret': {
        shareToken: 'share-demo-token-not-a-secret',
        bookingId: DEMO_IDS.bookings.ananyaMunnarConfirmed,
        departureId: DEMO_IDS.departures.alleppeyMorning,
        expiresAt: new Date(baseNow + 4 * hr).toISOString(),
        url: 'http://localhost:5173/share/share-demo-token-not-a-secret',
      },
      'expired-demo-token': {
        shareToken: 'expired-demo-token',
        bookingId: DEMO_IDS.bookings.ananyaMunnarConfirmed,
        departureId: DEMO_IDS.departures.alleppeyMorning,
        expiresAt: new Date(baseNow - 60_000).toISOString(),
        url: 'http://localhost:5173/share/expired-demo-token',
      },
    },
    recoveryMetrics: {
      retainedRevenuePct: CONTRACT_FIXTURES.recoveryMetrics.retainedRevenuePct,
      seatsRefilled: CONTRACT_FIXTURES.recoveryMetrics.seatsRefilled,
      refundsAvoidedInr: CONTRACT_FIXTURES.recoveryMetrics.refundsAvoidedInr,
      refundsIssuedInr: CONTRACT_FIXTURES.recoveryMetrics.refundsIssuedInr,
      cancellations: CONTRACT_FIXTURES.recoveryMetrics.cancellations,
    },
    voicePreferences: {
      [DEMO_IDS.users.touristAnanya]: {
        userId: DEMO_IDS.users.touristAnanya,
        phoneE164: '+919876541234',
        maskedPhone: '+91******1234',
        preferredLanguage: 'en',
        voiceCallConsent: false,
        quietHoursHonor: true,
      },
      [DEMO_IDS.users.touristLiam]: {
        userId: DEMO_IDS.users.touristLiam,
        phoneE164: '+33612345678',
        maskedPhone: '+33*****5678',
        preferredLanguage: 'fr',
        voiceCallConsent: true,
        quietHoursHonor: true,
      },
    },
    voiceCampaigns: [],
    incomingCall: null,
    voiceListeners: new Set(),
    graceGrantedCalls: new Set(),
  };
}

const ALLEPPEY_OSM_WATERWAY_COORDS: Array<[number, number]> = [
  [76.348338, 9.500068], [76.348398, 9.50017], [76.349115, 9.500061], [76.349195, 9.499967],
  [76.349324, 9.50003], [76.350342, 9.49988], [76.352426, 9.500074], [76.35281, 9.50022],
  [76.352803, 9.500461], [76.352996, 9.501328], [76.353249, 9.502803], [76.353368, 9.503534],
  [76.353304, 9.504407], [76.353392, 9.504965], [76.35354, 9.505729], [76.353623, 9.50623],
  [76.35371, 9.506952], [76.353735, 9.507158], [76.353902, 9.508266], [76.354006, 9.508698],
  [76.35399, 9.509162], [76.354019, 9.50983], [76.354054, 9.510491], [76.354157, 9.511402],
  [76.354329, 9.511962], [76.3545, 9.512644], [76.354791, 9.513643], [76.355153, 9.514656],
  [76.355504, 9.515568], [76.35595, 9.517486], [76.356293, 9.518948], [76.356931, 9.521534],
  [76.357146, 9.52228], [76.357241, 9.522768], [76.357355, 9.523686], [76.357618, 9.524879],
  [76.357668, 9.525104], [76.357998, 9.526037], [76.358206, 9.52643], [76.358429, 9.52654],
  [76.358795, 9.526666], [76.35929, 9.526737], [76.363163, 9.526729], [76.375353, 9.531878],
  [76.37782, 9.532718], [76.380493, 9.533874], [76.381819, 9.534028], [76.383067, 9.534469],
  [76.388052, 9.53621], [76.392228, 9.537705], [76.392934, 9.53793], [76.396176, 9.539123],
  [76.401134, 9.540907], [76.402726, 9.541517], [76.403316, 9.541731], [76.406156, 9.543038],
  [76.406429, 9.543626], [76.417768, 9.546966], [76.418432, 9.54642],
];

const ALLEPPEY_OSM_STOPS = [
  { id: '13131313-1313-4131-8131-131313131301', label: 'Alappuzha Finishing Point Jetty', kind: 'PICKUP' as const, lat: 9.500068, lng: 76.348338, distanceAlongM: 0 },
  { id: '13131313-1313-4131-8131-131313131302', label: 'Punnamada Lake · Nehru Pavilion', kind: 'WAYPOINT' as const, lat: 9.500461, lng: 76.352803, distanceAlongM: 530 },
  { id: '13131313-1313-4131-8131-131313131304', label: 'Vembanad Backwater Channel (NW3)', kind: 'WAYPOINT' as const, lat: 9.531878, lng: 76.375353, distanceAlongM: 4920 },
  { id: '13131313-1313-4131-8131-131313131303', label: 'Kuttanad Kayal Dock', kind: 'DOCK' as const, lat: 9.54642, lng: 76.418432, distanceAlongM: 10360 },
];

function getSampledAlleppeySailPoints(): Array<{ lat: number; lng: number; etaMinutes: number; stopId?: string }> {
  const coords = ALLEPPEY_OSM_WATERWAY_COORDS;
  const stops = ALLEPPEY_OSM_STOPS;
  const pickIndices = [0, 8, 17, 27, 37, 43, 49, 54, 58].filter((i) => i < coords.length);
  return pickIndices.map((idx, pos) => {
    const [lng, lat] = coords[idx];
    const progress = idx / Math.max(1, coords.length - 1);
    const etaMinutes = Math.max(0, Math.round((1 - progress) * 14));
    const stopId = pos === 0 ? stops[0]?.id : pos === 1 ? stops[1]?.id : pos === 5 ? stops[2]?.id : stops[3]?.id;
    return { lat, lng, etaMinutes, stopId };
  });
}

const ALLEPPEY_CURVED_SAIL_COORDS = getSampledAlleppeySailPoints();

function buildVoiceTemplates(tourTitle: string, stopName: string, etaMinutes: number): Record<LanguageCode, string> {
  return {
    en: `Namaste! Your ${tourTitle} boat arrives at ${stopName} in about ${etaMinutes} minutes. Press 1 if you are coming, or 2 if you need a couple more minutes.`,
    ml: `നമസ്കാരം! നിങ്ങളുടെ ${tourTitle} ബോട്ട് ഏകദേശം ${etaMinutes} മിനിറ്റിനുള്ളിൽ ${stopName} എത്തും. വരുന്നുവെങ്കിൽ 1 അമർത്തുക.`,
    hi: `नमस्ते! आपकी ${tourTitle} नाव लगभग ${etaMinutes} मिनट में ${stopName} पर पहुँच रही है। आने के लिए 1 दबाएँ या समय चाहिए तो 2 दबाएँ।`,
    fr: `Bonjour ! Votre bateau ${tourTitle} arrive à ${stopName} dans environ ${etaMinutes} minutes. Tapez 1 si vous arrivez, 2 pour demander un délai.`,
  };
}

function buildWeatherCancellationTemplates(tourTitle: string, reason: string): Record<LanguageCode, string> {
  return {
    en: `Important TideWatch weather notice: Your ${tourTitle} trip has been cancelled due to unclear and unsafe weather (${reason}). Open your TideWatch pass to reschedule or claim a full refund in one tap. Press 1 to confirm, or 2 for callback help.`,
    ml: `പ്രധാന TideWatch കാലാവസ്ഥാ അറിയിപ്പ്: അനിശ്ചിതവും സുരക്ഷിതമല്ലാത്തതുമായ കാലാവസ്ഥ (${reason}) കാരണം നിങ്ങളുടെ ${tourTitle} യാത്ര റദ്ദാക്കിയിരിക്കുന്നു. മറ്റൊരു സമയത്തേക്ക് മാറ്റാനോ റീഫണ്ടിനോ TideWatch തുറക്കുക. സ്ഥിരീകരിക്കാൻ 1 അമർത്തുക, സഹായത്തിനായി 2 അമർത്തുക.`,
    hi: `महत्वपूर्ण TideWatch मौसम सूचना: अनिश्चित और असुरक्षित मौसम (${reason}) के कारण आपकी ${tourTitle} यात्रा रद्द कर दी गई है। रीशेड्यूल या तुरंत रिफंड के लिए TideWatch खोलें। पुष्टि के लिए 1 दबाएँ, सहायता के लिए 2 दबाएँ।`,
    fr: `Avis météo TideWatch important : votre excursion ${tourTitle} est annulée en raison d'une météo incertaine (${reason}). Ouvrez TideWatch pour reprogrammer ou obtenir un remboursement immédiat. Tapez 1 pour confirmer, 2 pour demander de l'aide.`,
  };
}

function recomputeCampaignCounts(campaign: VoiceCampaignDto): VoiceCampaignDto {
  const answered = campaign.calls.filter((c) => c.status === 'ANSWERED').length;
  const coming = campaign.calls.filter((c) => c.response === 'COMING').length;
  const needMore = campaign.calls.filter((c) => c.response === 'NEED_MORE_TIME').length;
  const failed = campaign.calls.filter((c) => c.status === 'NO_ANSWER' || c.status === 'BUSY' || c.status === 'FAILED').length;
  return {
    ...campaign,
    totalTargeted: campaign.calls.length,
    answeredCount: answered,
    comingCount: coming,
    needMoreTimeCount: needMore,
    failedCount: failed,
  };
}

let STATE: MockState = buildInitialState();

function notifyPickupListeners(depId: string) {
  const snap = STATE.pickups[depId];
  if (!snap) return;
  STATE.gpsListeners[depId]?.forEach((cb) => cb({ ...snap }));
}

function notifyVoiceListeners() {
  STATE.voiceListeners.forEach((cb) => cb());
}

function findTourAndDep(departureId: string) {
  for (const t of STATE.tours) {
    const dep = t.departures.find((d) => d.id === departureId);
    if (dep) return { tour: t, dep };
  }
  return null;
}

export const mockBackend = {
  resetDemo() {
    Object.values(STATE.gpsTimers).forEach((t) => clearInterval(t));
    const listeners = STATE.gpsListeners;
    const voiceListeners = STATE.voiceListeners;
    STATE = buildInitialState();
    STATE.gpsListeners = listeners;
    STATE.voiceListeners = voiceListeners;
    Object.keys(STATE.pickups).forEach(notifyPickupListeners);
    notifyVoiceListeners();
    return { reset: true, seededAt: new Date().toISOString(), tours: STATE.tours.length };
  },

  login(email: string, _password: string): { accessToken: string; user: MockUser } {
    const lower = email.toLowerCase();
    if (lower.includes('admin')) {
      return {
        accessToken: 'mock-jwt-admin',
        user: { id: DEMO_IDS.users.adminPriya, email: DEMO_CREDENTIALS.admin.email, fullName: 'Priya Varma', role: 'ADMIN' },
      };
    }
    if (lower.includes('guide')) {
      return {
        accessToken: 'mock-jwt-guide',
        user: { id: DEMO_IDS.users.guideArjun, email: DEMO_CREDENTIALS.guide.email, fullName: 'Arjun Menon', role: 'GUIDE' },
      };
    }
    return {
      accessToken: 'mock-jwt-tourist',
      user: { id: DEMO_IDS.users.touristAnanya, email: DEMO_CREDENTIALS.tourist.email, fullName: 'Ananya Nair', role: 'TOURIST' },
    };
  },

  listTours(filters: {
    sameDay?: boolean;
    language?: string;
    category?: string;
    q?: string;
    location?: string;
    availableOnly?: boolean;
    date?: string;
  }) {
    const today = new Date().toISOString().slice(0, 10);
    const q = (filters.q || filters.location || '').trim().toLowerCase();
    const filtered: TourSummary[] = [];

    for (const t of STATE.tours) {
      if (filters.category && t.category !== filters.category) continue;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !t.locationName.toLowerCase().includes(q) &&
        !t.description.toLowerCase().includes(q)
      ) {
        continue;
      }
      const deps = t.departures.filter((d) => {
        if (filters.language && d.language !== filters.language) return false;
        if (filters.sameDay && d.startsAt.slice(0, 10) !== today) return false;
        if (filters.date && d.startsAt.slice(0, 10) !== filters.date) return false;
        if (filters.availableOnly && (d.seatsRemaining <= 0 || d.status === 'CANCELLED')) return false;
        return true;
      });
      if ((filters.language || filters.sameDay || filters.date || filters.availableOnly) && deps.length === 0) {
        continue;
      }
      filtered.push({ ...t, departures: deps.map((d) => ({ ...d })) });
    }
    return { tours: filtered, cacheHit: true };
  },

  getTourDetail(tourId: string) {
    const tour = STATE.tours.find((t) => t.id === tourId);
    if (!tour) throw new Error('Tour not found');
    return {
      ...tour,
      reviews: STATE.reviewsByTour[tourId] ?? [],
    };
  },

  listBookings(user: MockUser) {
    if (user.role === 'ADMIN') return STATE.bookings;
    return STATE.bookings.filter((b) => b.userId === user.id || b.userId === DEMO_IDS.users.touristAnanya);
  },

  createBooking(params: {
    user: MockUser;
    departureId: string;
    seats: number;
    paymentMethod: 'MOCK_UPI' | 'MOCK_CARD';
    idempotencyKey: string;
    simulatePaymentFailure?: boolean;
    phoneE164?: string | null;
    preferredLanguage?: LanguageCode;
    voiceCallConsent?: boolean;
  }): BookingResponse {
    if (STATE.idempotencyCache[params.idempotencyKey]) {
      return STATE.idempotencyCache[params.idempotencyKey];
    }
    const found = findTourAndDep(params.departureId);
    if (!found) throw new Error('Departure not found');
    const { tour, dep } = found;
    if (dep.status === 'CANCELLED') throw new Error('Departure is CANCELLED');
    if (dep.seatsRemaining < params.seats) throw new Error('Insufficient seats remaining');

    if (params.simulatePaymentFailure) {
      throw new Error('Mock payment declined (seats compensated back to pool)');
    }

    if (params.phoneE164 !== undefined || params.voiceCallConsent !== undefined || params.preferredLanguage !== undefined) {
      const existing = STATE.voicePreferences[params.user.id];
      const nextPhone = params.phoneE164 !== undefined ? params.phoneE164 : existing?.phoneE164 ?? null;
      STATE.voicePreferences[params.user.id] = {
        userId: params.user.id,
        phoneE164: nextPhone,
        maskedPhone: maskPhoneNumber(nextPhone),
        preferredLanguage: params.preferredLanguage ?? existing?.preferredLanguage ?? 'en',
        voiceCallConsent: params.voiceCallConsent ?? existing?.voiceCallConsent ?? false,
        quietHoursHonor: existing?.quietHoursHonor ?? true,
      };
    }

    dep.seatsRemaining -= params.seats;
    const bookingId = crypto.randomUUID();
    const ticketId = crypto.randomUUID();
    const expSec = Math.floor(new Date(dep.endsAt).getTime() / 1000) + 7200;

    const booking: BookingResponse = {
      id: bookingId,
      departureId: dep.id,
      userId: params.user.id,
      seats: params.seats,
      totalInr: tour.priceInr * params.seats,
      status: 'CONFIRMED',
      tourTitle: tour.title,
      startsAt: dep.startsAt,
      language: dep.language,
      pickupPointName: tour.pickupPointName,
      departureStatus: dep.status,
      ticket: {
        ticketId,
        departureId: dep.id,
        qrPayload: makeMockQrToken(ticketId, dep.id, expSec),
        expiresAt: new Date(expSec * 1000).toISOString(),
        status: 'ACTIVE',
      },
    };
    STATE.bookings.unshift(booking);
    STATE.idempotencyCache[params.idempotencyKey] = booking;
    STATE.sinkMessages.unshift({
      id: crypto.randomUUID(),
      channel: 'MOCK_SMS',
      recipient: params.user.email,
      subject: `QR Pass Issued — ${tour.title}`,
      body: `Confirmed ${params.seats} seat(s). Pickup: ${tour.pickupPointName}.`,
      sentAt: new Date().toISOString(),
    });
    return booking;
  },

  findAlternatives(bookingId: string): AlternativeDeparture[] {
    const b = STATE.bookings.find((x) => x.id === bookingId);
    if (!b) return [];
    const origin = findTourAndDep(b.departureId);
    if (!origin) return [];
    const results: AlternativeDeparture[] = [];
    for (const t of STATE.tours) {
      for (const d of t.departures) {
        if (d.id === b.departureId || d.status !== 'SCHEDULED' || d.seatsRemaining < b.seats) continue;
        let score = 40;
        const reasons: string[] = [];
        if (t.id === origin.tour.id) {
          score += 35;
          reasons.push('Same tour');
        } else if (t.category === origin.tour.category) {
          score += 20;
          reasons.push('Similar tour');
        }
        if (d.language === origin.dep.language) {
          score += 20;
          reasons.push(`Language (${d.language})`);
        }
        results.push({
          departureId: d.id,
          tourId: t.id,
          tourTitle: t.title,
          category: t.category,
          locationName: t.locationName,
          startsAt: d.startsAt,
          language: d.language,
          seatsRemaining: d.seatsRemaining,
          priceInr: t.priceInr,
          matchScore: Math.min(99, score),
          reason: reasons.join(' · ') || 'Available same-day alternative',
        });
      }
    }
    return results.sort((a, z) => z.matchScore - a.matchScore);
  },

  rebookOrRefund(params: { bookingId: string; choice: 'REBOOK' | 'REFUND'; targetDepartureId?: string }): BookingResponse {
    const b = STATE.bookings.find((x) => x.id === params.bookingId);
    if (!b) throw new Error('Booking not found');
    if (params.choice === 'REFUND') {
      b.status = 'REFUNDED';
      if (b.ticket) b.ticket.status = 'REVOKED';
      STATE.sinkMessages.unshift({
        id: crypto.randomUUID(),
        channel: 'MOCK_EMAIL',
        recipient: 'tourist@demo.test',
        subject: `Refund Processed — ₹${b.totalInr}`,
        body: `Full refund completed for booking ${b.id}.`,
        sentAt: new Date().toISOString(),
      });
      return { ...b };
    }
    if (!params.targetDepartureId) throw new Error('targetDepartureId required');
    const target = findTourAndDep(params.targetDepartureId);
    if (!target || target.dep.seatsRemaining < b.seats) throw new Error('Alternative departure unavailable');
    target.dep.seatsRemaining -= b.seats;
    b.status = 'RESCHEDULED';
    if (b.ticket) b.ticket.status = 'REVOKED';

    const newTicketId = crypto.randomUUID();
    const expSec = Math.floor(new Date(target.dep.endsAt).getTime() / 1000) + 7200;
    const replacement: BookingResponse = {
      id: crypto.randomUUID(),
      departureId: target.dep.id,
      userId: b.userId,
      seats: b.seats,
      totalInr: target.tour.priceInr * b.seats,
      status: 'CONFIRMED',
      tourTitle: target.tour.title,
      startsAt: target.dep.startsAt,
      language: target.dep.language,
      pickupPointName: target.tour.pickupPointName,
      departureStatus: target.dep.status,
      ticket: {
        ticketId: newTicketId,
        departureId: target.dep.id,
        qrPayload: makeMockQrToken(newTicketId, target.dep.id, expSec),
        expiresAt: new Date(expSec * 1000).toISOString(),
        status: 'ACTIVE',
      },
    };
    STATE.bookings.unshift(replacement);
    return replacement;
  },

  getPickup(departureId: string): PickupSnapshot {
    const snap = STATE.pickups[departureId];
    if (!snap) throw new Error('Pickup snapshot not found');
    return { ...snap };
  },

  subscribePickup(departureId: string, cb: (snap: PickupSnapshot) => void): () => void {
    if (!STATE.gpsListeners[departureId]) STATE.gpsListeners[departureId] = new Set();
    STATE.gpsListeners[departureId].add(cb);
    return () => {
      STATE.gpsListeners[departureId]?.delete(cb);
    };
  },

  startGps(departureId: string) {
    const snap = STATE.pickups[departureId];
    if (!snap) throw new Error('Departure not found');
    if (STATE.gpsTimers[departureId]) clearInterval(STATE.gpsTimers[departureId]);
    STATE.gpsStepIndex[departureId] = 0;

    const emitStep = (idx: number) => {
      const wps = snap.routeWaypoints.length ? snap.routeWaypoints : [{ lat: 9.4981, lng: 76.3388, label: 'Jetty' }];
      const clamped = Math.min(idx, wps.length - 1);
      const wp = wps[clamped];
      const arrived = clamped >= wps.length - 1;
      const nowIso = new Date().toISOString();
      snap.pickupStatus = arrived ? 'ARRIVED' : 'EN_ROUTE';
      snap.lastReportedLocation = {
        lat: wp.lat,
        lng: wp.lng,
        headingDeg: (streamPickupFixture as any).payload?.headingDeg ?? 142,
        speedKmh: arrived ? 0 : 22,
        reportedAt: nowIso,
      };
      snap.etaMinutes = arrived ? 0 : (wps.length - 1 - clamped) * 3;
      if (arrived) {
        snap.confirmedArrivalAt = nowIso;
        clearInterval(STATE.gpsTimers[departureId]);
        delete STATE.gpsTimers[departureId];
      }
      snap.updatedAt = nowIso;
      const found = findTourAndDep(departureId);
      if (found) found.dep.pickupStatus = snap.pickupStatus;
      notifyPickupListeners(departureId);
    };

    emitStep(0);
    STATE.gpsTimers[departureId] = setInterval(() => {
      const next = (STATE.gpsStepIndex[departureId] ?? 0) + 1;
      STATE.gpsStepIndex[departureId] = next;
      emitStep(next);
    }, 3000);
    return { started: true, departureId };
  },

  markArrived(departureId: string) {
    if (STATE.gpsTimers[departureId]) {
      clearInterval(STATE.gpsTimers[departureId]);
      delete STATE.gpsTimers[departureId];
    }
    const snap = STATE.pickups[departureId];
    if (!snap) throw new Error('Departure not found');
    const wp = snap.routeWaypoints.at(-1) ?? { lat: snap.pickupPoint.lat, lng: snap.pickupPoint.lng, label: snap.pickupPoint.label };
    const nowIso = new Date().toISOString();
    snap.pickupStatus = 'ARRIVED';
    snap.lastReportedLocation = { lat: wp.lat, lng: wp.lng, headingDeg: 0, speedKmh: 0, reportedAt: nowIso };
    snap.etaMinutes = 0;
    snap.confirmedArrivalAt = nowIso;
    snap.updatedAt = nowIso;
    const found = findTourAndDep(departureId);
    if (found) {
      found.dep.pickupStatus = 'ARRIVED';
      found.dep.guideArrivedAt = nowIso;
    }
    notifyPickupListeners(departureId);
    return { ...snap };
  },

  injectWeather(departureId: string, scenario: WeatherScenarioKind): WeatherEvaluationResponse {
    const found = findTourAndDep(departureId);
    if (!found) throw new Error('Departure not found');
    const { tour, dep } = found;

    const isSevere = scenario === 'RAIN' || scenario === 'HIGH_WIND' || scenario === 'ROUGH_SEA';
    const decisionId = crypto.randomUUID();
    const wx =
      scenario === 'CLEAR'
        ? { source: 'FIXTURE', rainMmPerHr: 0.4, windSpeedKnots: 7, waveHeightMeters: 0.4, visibilityKm: 12 }
        : scenario === 'HIGH_WIND'
          ? { source: 'FIXTURE', rainMmPerHr: 11, windSpeedKnots: 31, waveHeightMeters: 1.9, visibilityKm: 3.0 }
          : scenario === 'ROUGH_SEA'
            ? { source: 'FIXTURE', rainMmPerHr: 14, windSpeedKnots: 26, waveHeightMeters: 2.5, visibilityKm: 2.2 }
            : { source: 'FIXTURE', rainMmPerHr: 28.5, windSpeedKnots: 29, waveHeightMeters: 2.3, visibilityKm: 1.8 };

    const riskScore = isSevere ? 92 : 14;
    const executedAction = isSevere ? 'CANCELLED' : 'NONE';
    const recommendedAction = isSevere ? 'CANCEL' : 'PROCEED';

    if (isSevere && dep.status !== 'CANCELLED') {
      dep.status = 'CANCELLED';
      for (const b of STATE.bookings) {
        if (b.departureId === dep.id && b.status === 'CONFIRMED') {
          b.status = 'CANCELLED';
          b.departureStatus = 'CANCELLED';
          if (b.ticket) b.ticket.status = 'REVOKED';
          STATE.notifications.unshift({
            id: crypto.randomUUID(),
            userId: b.userId,
            bookingId: b.id,
            channel: 'IN_APP',
            title: 'Weather Cancellation Alert — 1-Tap Swap Ready',
            body: `${tour.title} cancelled (${scenario}). Choose a free reschedule or instant refund.`,
            read: false,
            createdAt: new Date().toISOString(),
          });
          STATE.sinkMessages.unshift({
            id: crypto.randomUUID(),
            channel: 'MOCK_SMS',
            recipient: 'tourist@demo.test',
            subject: `Departure Cancelled (${scenario})`,
            body: `${tour.title} cancelled due to ${scenario}. Open app for 1-tap swap.`,
            sentAt: new Date().toISOString(),
          });
        }
      }
    }

    const record = {
      id: decisionId,
      departure_id: dep.id,
      tour_title: tour.title,
      agent_mode: 'SIMULATION' as const,
      model_name: 'deterministic-sim-v1',
      recommended_action: recommendedAction,
      executed_action: executedAction,
      decision_action: isSevere ? 'EXECUTED' : 'RECOMMENDED',
      confidence: isSevere ? 0.94 : 0.91,
      rationale: isSevere
        ? `SIMULATION: Deterministic ${tour.category} thresholds breached (${scenario}). Auto-cancelled departure & notified travellers.`
        : `SIMULATION: Conditions clear; safe to proceed.`,
      weather_snapshot: wx,
      risk_evaluation: {
        riskScore,
        riskLevel: isSevere ? 'CRITICAL' : 'LOW',
        hardThresholdBreached: isSevere,
        breachedRules: isSevere ? [`HARD_${scenario}_THRESHOLD_BREACHED`] : [],
      },
      tool_calls: [
        { tool: 'get_weather_forecast', input: { location: tour.locationName }, output: wx },
        { tool: 'get_departure_risk', input: { departureId: dep.id }, output: { riskScore, hardThresholdBreached: isSevere } },
        ...(isSevere ? [{ tool: 'cancel_departure', input: { departureId: dep.id, reason: scenario }, output: { cancelled: true } }] : []),
      ],
      admin_override_action: null,
      created_at: new Date().toISOString(),
    };
    STATE.decisions.unshift(record);

    return {
      decisionId,
      departureId: dep.id,
      agentMode: 'SIMULATION',
      modelName: 'deterministic-sim-v1',
      recommendedAction,
      executedAction,
      confidence: record.confidence,
      riskScore,
      rationale: record.rationale,
      toolTrace: record.tool_calls,
      createdAt: record.created_at,
    };
  },

  overrideDecision(decisionId: string, action: 'APPROVE_CANCEL' | 'KEEP_ACTIVE', reason: string) {
    const dec = STATE.decisions.find((d) => d.id === decisionId);
    if (!dec) throw new Error('Decision not found');
    dec.admin_override_action = action;
    dec.decision_action = 'OVERRIDDEN';
    if (action === 'APPROVE_CANCEL') {
      dec.executed_action = 'CANCELLED';
      const found = findTourAndDep(dec.departure_id);
      if (found) found.dep.status = 'CANCELLED';
    }
    STATE.auditLogs.unshift({
      id: crypto.randomUUID(),
      actor_role: 'ADMIN',
      action: 'AI_DECISION_OVERRIDE',
      target_type: 'AI_DECISION',
      target_id: decisionId,
      created_at: new Date().toISOString(),
    });
    return { decisionId, action, reason };
  },

  guideDepartures() {
    const rows: any[] = [];
    for (const t of STATE.tours) {
      for (const d of t.departures) {
        const manifest = STATE.bookings
          .filter((b) => b.departureId === d.id && (b.status === 'CONFIRMED' || b.status === 'CHECKED_IN'))
          .map((b) => ({
            booking_id: b.id,
            guest_name: b.userId === DEMO_IDS.users.touristLiam ? 'Liam Mercer' : 'Ananya Nair',
            seats: b.seats,
            booking_status: b.status,
            ticket_id: b.ticket?.ticketId ?? null,
            ticket_status: b.ticket?.status ?? null,
          }));
        rows.push({
          id: d.id,
          tour_title: t.title,
          pickup_point_name: t.pickupPointName,
          starts_at: d.startsAt,
          language: d.language,
          status: d.status,
          pickup_status: d.pickupStatus,
          guide_arrived_at: d.guideArrivedAt,
          manifest,
        });
      }
    }
    return rows;
  },

  verifyCheckin(departureId: string, qrPayload: string): { result: CheckinOutcome; ticketId: string | null; seats: number | null; checkedInAt: string | null } {
    try {
      const normalized = qrPayload.replace(/-/g, '+').replace(/_/g, '/');
      const parsed = JSON.parse(atob(normalized)) as { t: string; d: string; exp: number; s: string };
      if (!parsed.t || !parsed.d || !parsed.s || parsed.s.startsWith('00')) {
        return { result: 'INVALID_SIGNATURE', ticketId: parsed.t ?? null, seats: null, checkedInAt: null };
      }
      if (parsed.exp * 1000 < Date.now()) {
        return { result: 'EXPIRED', ticketId: parsed.t, seats: null, checkedInAt: null };
      }
      if (parsed.d !== departureId) {
        return { result: 'WRONG_DEPARTURE', ticketId: parsed.t, seats: null, checkedInAt: null };
      }
      const found = findTourAndDep(departureId);
      if (found?.dep.status === 'CANCELLED') {
        return { result: 'CANCELLED_DEPARTURE', ticketId: parsed.t, seats: null, checkedInAt: null };
      }
      if (STATE.usedTickets.has(parsed.t)) {
        return { result: 'ALREADY_USED', ticketId: parsed.t, seats: null, checkedInAt: null };
      }
      STATE.usedTickets.add(parsed.t);
      const booking = STATE.bookings.find((b) => b.ticket?.ticketId === parsed.t);
      if (booking) {
        booking.status = 'CHECKED_IN';
        if (booking.ticket) booking.ticket.status = 'USED';
      }
      return {
        result: 'VALID',
        ticketId: parsed.t,
        seats: booking?.seats ?? 1,
        checkedInAt: new Date().toISOString(),
      };
    } catch {
      return { result: 'INVALID_SIGNATURE', ticketId: null, seats: null, checkedInAt: null };
    }
  },

  triggerMissingGuide() {
    STATE.clockOffsetMins += 25;
    const dep = findTourAndDep(DEMO_IDS.departures.trivandrumMissingGuide)?.dep;
    if (dep && !dep.missingGuideAlerted) {
      dep.missingGuideAlerted = true;
      const alert = {
        id: crypto.randomUUID(),
        departure_id: dep.id,
        alert_type: 'MISSING_GUIDE_30M',
        severity: 'CRITICAL',
        message: 'No guide check-in recorded within 30 mins of start for Trivandrum Heritage Fort Walk.',
        created_at: new Date().toISOString(),
      };
      STATE.alerts.unshift(alert);
      STATE.auditLogs.unshift({
        id: crypto.randomUUID(),
        actor_role: 'SYSTEM',
        action: 'MISSING_GUIDE_30M_ALERT',
        target_type: 'DEPARTURE',
        target_id: dep.id,
        created_at: new Date().toISOString(),
      });
    }
    return { demoClockOffsetMins: STATE.clockOffsetMins, alerts: STATE.alerts };
  },

  runLegacyImport(filename?: string, content?: string) {
    const file = filename || `java_office_export_${Date.now()}.csv`;
    const rows = content ? content.trim().split(/\r?\n/).length - 1 : 3;
    const failed = content ? (content.includes('-') ? 1 : 0) : 1;
    const imported = Math.max(0, rows - failed);
    STATE.legacyFiles.unshift({
      id: crypto.randomUUID(),
      filename: file,
      sha256: Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join('') + '...mock',
      rows_total: rows,
      rows_imported: imported,
      rows_failed: failed,
      imported_at: new Date().toISOString(),
    });
    if (failed > 0) {
      STATE.legacyDeadLetters.unshift({
        id: crypto.randomUUID(),
        filename: file,
        row_number: rows + 1,
        error_reason: 'seats: Invalid negative seat count (-3)',
      });
    }
    return { filename: file, imported, deadLetters: failed };
  },

  triggerDemo(scenario: DemoScenario, departureId?: string) {
    const depId = departureId ?? DEMO_IDS.departures.alleppeyMorning;
    switch (scenario) {
      case 'RESET_DEMO':
        return this.resetDemo();
      case 'START_PICKUP_BUS':
        return this.startGps(depId);
      case 'MARK_PICKUP_ARRIVED':
        return this.markArrived(depId);
      case 'INJECT_ALLEPPEY_RAIN':
        return this.injectWeather(depId, 'RAIN');
      case 'ADVANCE_CLOCK_MISSING_GUIDE':
        return this.triggerMissingGuide();
      case 'RUN_LEGACY_CSV_SYNC':
        return this.runLegacyImport();
    }
  },

  getAdminDecisions: () => STATE.decisions,
  getAdminAlerts: () => STATE.alerts,
  getAdminAuditLogs: () => STATE.auditLogs,
  getAdminLegacyStatus: () => ({ files: STATE.legacyFiles, deadLetters: STATE.legacyDeadLetters }),
  getNotifications: () => STATE.notifications,
  getSinkMessages: () => STATE.sinkMessages,

  // ===== V2 Stage 0b Contract Implementations (F1-F3, F5-F9) =====
  getDepartureHealth(departureId: string) {
    const found = findTourAndDep(departureId);
    if (!found) return { ...CONTRACT_FIXTURES.healthGo, departureId };
    const { tour, dep } = found;
    if (dep.status === 'CANCELLED' || STATE.decisions.some((d) => d.departure_id === departureId && d.recommended_action === 'CANCEL')) {
      return { ...CONTRACT_FIXTURES.healthAtRisk, departureId, tourId: tour.id, computedAt: new Date().toISOString() };
    }
    if (tour.category === 'HIKE') {
      return { ...CONTRACT_FIXTURES.healthWatch, departureId, tourId: tour.id, computedAt: new Date().toISOString() };
    }
    return { ...CONTRACT_FIXTURES.healthGo, departureId, tourId: tour.id, computedAt: new Date().toISOString() };
  },

  setWeatherGuard(bookingId: string, userId: string, fallback: 'RESCHEDULE' | 'REFUND', preferredDepartureId?: string | null) {
    const pref = {
      bookingId,
      userId,
      fallback,
      preferredDepartureId: fallback === 'RESCHEDULE' ? (preferredDepartureId ?? DEMO_IDS.departures.alleppeyCoveredAlt) : null,
      updatedAt: new Date().toISOString(),
    };
    STATE.weatherGuards[bookingId] = pref;
    return pref;
  },

  getWeatherGuard(bookingId: string) {
    return STATE.weatherGuards[bookingId] ?? null;
  },

  getDecisionReceipt(decisionId: string) {
    if (decisionId === CONTRACT_FIXTURES.decisionReceiptTampered.decisionId) {
      return CONTRACT_FIXTURES.decisionReceiptTampered;
    }
    const found = STATE.decisions.find((d) => d.id === decisionId);
    const verified = CONTRACT_FIXTURES.decisionReceiptVerified;
    if (!found) return verified;
    return {
      ...verified,
      decisionId: found.id,
      departureId: found.departure_id,
      agentMode: found.agent_mode ?? 'SIMULATION',
      decisionAction: found.admin_override_action
        ? 'OVERRIDDEN'
        : found.executed_action === 'CANCELLED'
          ? 'EXECUTED'
          : 'RECOMMENDED',
      riskScore: Number(found.risk_evaluation?.riskScore ?? verified.riskScore),
      recommendedAction: found.recommended_action ?? verified.recommendedAction,
      confidence: Number(found.confidence ?? verified.confidence),
      rationale: found.rationale ?? verified.rationale,
      canonicalRow: {
        decisionId: found.id,
        departureId: found.departure_id,
        agentMode: found.agent_mode ?? 'SIMULATION',
        riskScore: Number(found.risk_evaluation?.riskScore ?? verified.riskScore),
        recommendedAction: found.recommended_action ?? verified.recommendedAction,
        confidence: Number(found.confidence ?? verified.confidence),
        rationale: found.rationale ?? verified.rationale,
      },
      createdAt: found.created_at ?? verified.createdAt,
      chainValid: true,
    };
  },

  verifyDecisionChain(simulateTamper = false) {
    if (simulateTamper) return CONTRACT_FIXTURES.verifyChainTampered;
    return {
      ...CONTRACT_FIXTURES.verifyChainValid,
      entriesChecked: Math.max(CONTRACT_FIXTURES.verifyChainValid.entriesChecked, STATE.decisions.length),
    };
  },

  queryConcierge(query: string, language?: string) {
    const q = query.trim().toLowerCase();
    let category: string | undefined;
    let hub: string | undefined;
    let detectedLang = language || undefined;

    if (/boat|shikara|backwater|ബോട്ട്|नाव|croisi/i.test(q)) category = 'BOAT';
    else if (/hike|tea|ridge|മു|मुन्नार|randon/i.test(q)) category = 'HIKE';
    else if (/walk|fort|city|ട്രി|पैदल|balade/i.test(q)) category = 'CITY_WALK';

    if (/alleppey|ആലപ്പുഴ|अल्लेप्पी/i.test(q)) hub = 'Alleppey';
    else if (/munnar|മു|मुन्नार/i.test(q)) hub = 'Munnar';
    else if (/trivandrum|തിരു/i.test(q)) hub = 'Trivandrum';

    if (/[\u0D00-\u0D7F]/.test(query)) detectedLang = 'ml';
    else if (/[\u0900-\u097F]/.test(query)) detectedLang = 'hi';
    else if (/croisi|balade|franç/i.test(q)) detectedLang = 'fr';

    const matches = STATE.tours.filter((t) => {
      if (category && t.category !== category) return false;
      if (hub && !t.locationName.toLowerCase().includes(hub.toLowerCase())) return false;
      return true;
    });
    const list = matches.length > 0 ? matches : STATE.tours;
    const firstDep = list[0]?.departures[0];
    const health = firstDep ? this.getDepartureHealth(firstDep.id) : CONTRACT_FIXTURES.healthGo;

    return {
      reply: `Found ${list.length} Kerala tour${list.length === 1 ? '' : 's'} matching your question.`,
      explanation: `Filtered${category ? ` category=${category}` : ''}${hub ? `, hub=${hub}` : ''}${detectedLang ? `, lang=${detectedLang}` : ''}. Lowest risk departure is ${health.level} (score ${health.score}/100). Read-only: no booking was made.`,
      agentMode: 'SIMULATION' as const,
      modelName: null,
      structuredFilters: { category, language: detectedLang, location: hub },
      recommendedTours: list.map((t) => ({ ...t })),
      toolCalls: [
        { tool: 'search_tours', input: { query, category, hub, language: detectedLang }, output: { count: list.length } },
        ...(firstDep
          ? [{ tool: 'get_health_score', input: { departureId: firstDep.id }, output: { score: health.score, level: health.level } }]
          : []),
      ],
    };
  },

  joinWaitlist(userId: string, departureId: string, seats = 1) {
    const entry = {
      id: crypto.randomUUID(),
      departureId,
      userId,
      seats,
      status: 'WAITING',
      position: STATE.waitlistEntries.length + 1,
      createdAt: new Date().toISOString(),
    };
    STATE.waitlistEntries.push(entry);
    return entry;
  },

  leaveWaitlist(entryId: string) {
    const idx = STATE.waitlistEntries.findIndex((w) => w.id === entryId);
    if (idx >= 0) {
      STATE.waitlistEntries[idx] = { ...STATE.waitlistEntries[idx], status: 'LEFT' };
      return STATE.waitlistEntries[idx];
    }
    return { ...CONTRACT_FIXTURES.waitlistJoin, id: entryId, status: 'LEFT' };
  },

  listWaitlistOffers() {
    return STATE.waitlistOffers;
  },

  acceptWaitlistOffer(offerId: string) {
    STATE.waitlistOffers = STATE.waitlistOffers.map((o) =>
      o.id === offerId ? { ...o, status: 'ACCEPTED' } : o,
    );
    STATE.recoveryMetrics.seatsRefilled += 1;
    STATE.recoveryMetrics.refundsAvoidedInr += 1400;
    STATE.recoveryMetrics.retainedRevenuePct = Number(
      Math.min(99, STATE.recoveryMetrics.retainedRevenuePct + 1.5).toFixed(1),
    );
    return STATE.waitlistOffers.find((o) => o.id === offerId) ?? { ...CONTRACT_FIXTURES.waitlistAccept, id: offerId };
  },

  declineWaitlistOffer(offerId: string) {
    STATE.waitlistOffers = STATE.waitlistOffers.map((o) =>
      o.id === offerId ? { ...o, status: 'DECLINED' } : o,
    );
    return STATE.waitlistOffers.find((o) => o.id === offerId) ?? { ...CONTRACT_FIXTURES.waitlistAccept, id: offerId, status: 'DECLINED' };
  },

  getRecoveryMetrics() {
    return {
      ...STATE.recoveryMetrics,
      waitlistEntries: STATE.waitlistEntries,
      computedAt: new Date().toISOString(),
    };
  },

  listGuideReplacements(departureId: string) {
    const rows = STATE.guideReplacements.filter((g) => g.departureId === departureId);
    return rows.length > 0 ? rows : STATE.guideReplacements;
  },

  approveGuideReplacement(departureId: string, recommendationId: string) {
    let approvedRow: any = null;
    STATE.guideReplacements = STATE.guideReplacements.map((r) => {
      if (r.recommendationId === recommendationId) {
        approvedRow = { ...r, status: 'APPROVED' };
        return approvedRow;
      }
      return { ...r, status: r.status === 'APPROVED' ? 'APPROVED' : 'SUPERSEDED' };
    });
    const found = findTourAndDep(departureId);
    if (found && approvedRow) {
      found.dep.guideName = approvedRow.guideName;
      found.dep.guideId = approvedRow.guideId;
      STATE.auditLogs.unshift({
        id: crypto.randomUUID(),
        actor_role: 'ADMIN',
        action: 'GUIDE_REPLACEMENT_APPROVED',
        target_type: 'DEPARTURE',
        target_id: departureId,
        created_at: new Date().toISOString(),
      });
    }
    return approvedRow ?? { ...STATE.guideReplacements[0], recommendationId, status: 'APPROVED' };
  },

  getPublicKey() {
    return CONTRACT_FIXTURES.ticketsPublicKey;
  },

  getGuideOfflineBundle() {
    return {
      ...CONTRACT_FIXTURES.guideOfflineBundle,
      expiresAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
      manifest: STATE.tours.flatMap((t) =>
        t.departures
          .filter((d) => d.status !== 'CANCELLED')
          .map((d) => ({
            departureId: d.id,
            tourTitle: t.title,
            startsAt: d.startsAt,
            pickupPoint: {
              id: d.id,
              name: t.pickupPointName,
              lat: t.pickupLat,
              lng: t.pickupLng,
            },
            tickets: STATE.bookings
              .filter((b) => b.departureId === d.id && b.ticket)
              .map((b) => ({
                ticketId: b.ticket!.ticketId,
                bookingId: b.id,
                seats: b.seats,
                guestName: 'Verified Guest',
              })),
          })),
      ),
    };
  },

  syncOfflineCheckins(req: {
    deviceId: string;
    entries: Array<{ ticketId: string; departureId: string; checkedInAt: string; kid: string; signature: string; qrPayload?: string }>;
  }) {
    const results = req.entries.map((item) => {
      if (item.signature.startsWith('00') || item.signature.includes('invalid')) {
        return { ticketId: item.ticketId, outcome: 'INVALID_SIGNATURE' as const, message: 'Ed25519 signature verification failed' };
      }
      if (item.qrPayload) {
        const verified = this.verifyCheckin(item.departureId, item.qrPayload);
        if (verified.result === 'VALID') {
          return { ticketId: verified.ticketId ?? item.ticketId, outcome: 'ACCEPTED' as const };
        }
        if (verified.result === 'ALREADY_USED') {
          return { ticketId: verified.ticketId ?? item.ticketId, outcome: 'DUPLICATE' as const, message: 'Ticket already checked in (single-use)' };
        }
        if (verified.result === 'EXPIRED') {
          return { ticketId: verified.ticketId ?? item.ticketId, outcome: 'EXPIRED' as const, message: 'Ticket expired' };
        }
        return { ticketId: verified.ticketId ?? item.ticketId, outcome: 'INVALID_SIGNATURE' as const, message: 'Ed25519 signature verification failed' };
      }
      if (STATE.usedTickets.has(item.ticketId)) {
        return { ticketId: item.ticketId, outcome: 'DUPLICATE' as const, message: 'Ticket already checked in (single-use)' };
      }
      STATE.usedTickets.add(item.ticketId);
      return { ticketId: item.ticketId, outcome: 'ACCEPTED' as const };
    });
    return { results, syncedAt: new Date().toISOString() };
  },

  createShareLink(bookingId: string, expiresInMinutes = 240) {
    const b = STATE.bookings.find((x) => x.id === bookingId);
    const depId = b?.departureId ?? DEMO_IDS.departures.alleppeyMorning;
    const shareToken = `share-${crypto.randomUUID().slice(0, 12)}`;
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';
    const record = {
      shareToken,
      bookingId,
      departureId: depId,
      expiresAt: new Date(Date.now() + expiresInMinutes * 60_000).toISOString(),
      url: `${origin}/share/${shareToken}`,
    };
    STATE.shareLinks[shareToken] = record;
    return record;
  },

  getSharePickupStatus(token: string) {
    const link = STATE.shareLinks[token];
    if (!link) {
      throw Object.assign(new Error('Share link not found.'), { status: 404, code: 'NOT_FOUND' });
    }
    if (new Date(link.expiresAt).getTime() <= Date.now() || token.includes('expired')) {
      throw Object.assign(new Error('This pickup share link has expired.'), {
        status: 410,
        code: 'SHARE_LINK_EXPIRED',
        expiresAt: link.expiresAt,
      });
    }
    const found = findTourAndDep(link.departureId);
    const snap = STATE.pickups[link.departureId];
    return {
      departureId: link.departureId,
      tourTitle: found?.tour.title ?? CONTRACT_FIXTURES.sharePickupValid.tourTitle,
      startsAt: found?.dep.startsAt ?? CONTRACT_FIXTURES.sharePickupValid.startsAt,
      guideStatus: snap?.pickupStatus ?? 'EN_ROUTE',
      pickupPoint: {
        id: link.departureId,
        name: found?.tour.pickupPointName ?? CONTRACT_FIXTURES.sharePickupValid.pickupPoint.name,
        lat: found?.tour.pickupLat ?? 9.5009,
        lng: found?.tour.pickupLng ?? 76.3435,
      },
      etaMinutes: snap?.etaMinutes ?? 12,
      statusLabel:
        snap?.pickupStatus === 'ARRIVED'
          ? 'Guide & shuttle arrived at pickup point'
          : snap?.pickupStatus === 'EN_ROUTE'
            ? `Guide en route — pickup in about ${snap?.etaMinutes ?? 12} minutes`
            : 'Shuttle scheduled — awaiting dispatch',
      expiresAt: link.expiresAt,
    };
  },

  // ===== V2.1 Stage 0c Contract Mock Implementations (F10 + F11) =====
  getDepartureRoute(departureId: string) {
    if (departureId === DEMO_IDS.departures.alleppeyMorning || departureId === DEMO_IDS.departures.alleppeyCoveredAlt) {
      return {
        ...CONTRACT_FIXTURES.departureRoute,
        departureId,
        geojson: { type: 'LineString' as const, coordinates: ALLEPPEY_OSM_WATERWAY_COORDS },
        totalDistanceM: 10360,
        stops: ALLEPPEY_OSM_STOPS,
      };
    }
    const snap = STATE.pickups[departureId];
    const wps = snap?.routeWaypoints?.length
      ? snap.routeWaypoints
      : [{ lat: snap?.pickupPoint.lat ?? 9.5009, lng: snap?.pickupPoint.lng ?? 76.3435, label: snap?.pickupPoint.label ?? 'Pickup' }];
    return {
      departureId,
      routeId: departureId,
      geojson: {
        type: 'LineString' as const,
        coordinates: wps.map((w) => [w.lng, w.lat]),
      },
      totalDistanceM: 3200,
      stops: wps.map((w, idx) => ({
        id: `13131313-1313-4131-8131-13131313130${idx + 1}`,
        label: w.label,
        kind: (idx === wps.length - 1 ? 'PICKUP' : 'WAYPOINT') as 'PICKUP' | 'WAYPOINT' | 'DOCK',
        lat: w.lat,
        lng: w.lng,
        distanceAlongM: idx * 1000,
      })),
    };
  },

  getDepartureTrip(departureId: string) {
    const snap = STATE.pickups[departureId];
    const loc = snap?.lastReportedLocation ?? { lat: snap?.pickupPoint.lat ?? 9.495, lng: snap?.pickupPoint.lng ?? 76.3388, headingDeg: 45 };
    const etaMinutes = snap?.etaMinutes ?? 10;
    const phase = snap?.pickupStatus === 'ARRIVED'
      ? 'ARRIVED'
      : snap?.pickupStatus === 'NOT_STARTED'
        ? 'BOARDING'
        : etaMinutes <= 5
          ? 'APPROACHING'
          : 'CRUISING';
    return {
      departureId,
      phase,
      progressPct: phase === 'ARRIVED' ? 100 : phase === 'APPROACHING' ? 85 : phase === 'CRUISING' ? 45 : 0,
      etaSeconds: etaMinutes * 60,
      distanceRemainingM: Math.max(0, etaMinutes * 250),
      currentStopId: CONTRACT_FIXTURES.departureRoute.stops[2]?.id ?? null,
      boatPosition: {
        lat: loc.lat,
        lng: loc.lng,
        bearingDeg: loc.headingDeg ?? 45,
      },
      updatedAt: new Date().toISOString(),
    };
  },

  subscribeVoiceEvents(cb: () => void): () => void {
    STATE.voiceListeners.add(cb);
    return () => {
      STATE.voiceListeners.delete(cb);
    };
  },

  getVoicePreferences(userId: string): VoicePreferencesDto {
    const existing = STATE.voicePreferences[userId];
    if (existing) return { ...existing };
    return {
      userId,
      phoneE164: null,
      maskedPhone: 'Not provided',
      preferredLanguage: 'en',
      voiceCallConsent: false,
      quietHoursHonor: true,
    };
  },

  updateVoicePreferences(
    userId: string,
    patch: { phoneE164?: string | null; preferredLanguage?: LanguageCode; voiceCallConsent?: boolean },
  ): VoicePreferencesDto {
    const cur = this.getVoicePreferences(userId);
    const nextPhone = patch.phoneE164 !== undefined ? patch.phoneE164 : cur.phoneE164;
    const updated: VoicePreferencesDto = {
      userId,
      phoneE164: nextPhone,
      maskedPhone: maskPhoneNumber(nextPhone),
      preferredLanguage: patch.preferredLanguage ?? cur.preferredLanguage,
      voiceCallConsent: patch.voiceCallConsent !== undefined ? patch.voiceCallConsent : cur.voiceCallConsent,
      quietHoursHonor: cur.quietHoursHonor,
    };
    STATE.voicePreferences[userId] = updated;
    notifyVoiceListeners();
    return { ...updated };
  },

  startSail(departureId: string, speed: 1 | 5 | 10 = 10) {
    const snap = STATE.pickups[departureId];
    if (!snap) throw new Error('Departure not found');
    if (STATE.gpsTimers[departureId]) clearInterval(STATE.gpsTimers[departureId]);

    const coords =
      departureId === DEMO_IDS.departures.alleppeyMorning
        ? ALLEPPEY_CURVED_SAIL_COORDS
        : (snap.routeWaypoints.length ? snap.routeWaypoints : [{ lat: snap.pickupPoint.lat, lng: snap.pickupPoint.lng, label: snap.pickupPoint.label }]).map(
            (w, idx, arr) => ({
              lat: w.lat,
              lng: w.lng,
              etaMinutes: Math.max(0, (arr.length - 1 - idx) * 3),
              stopId: `stop-${idx + 1}`,
            }),
          );

    const intervalMs = speed >= 10 ? 320 : speed >= 5 ? 600 : 1400;
    let stepIdx = 0;

    const emitPoint = (idx: number) => {
      const clamped = Math.min(idx, coords.length - 1);
      const pt = coords[clamped];
      const arrived = clamped >= coords.length - 1;
      const nowIso = new Date().toISOString();
      snap.pickupStatus = arrived ? 'ARRIVED' : 'EN_ROUTE';
      snap.etaMinutes = pt.etaMinutes;
      snap.lastReportedLocation = {
        lat: pt.lat,
        lng: pt.lng,
        headingDeg: 52,
        speedKmh: arrived ? 0 : 18,
        reportedAt: nowIso,
      };
      if (pt.etaMinutes <= 5 && pt.etaMinutes > 0) {
        this.triggerArrivalCalls(departureId, pt.stopId ?? 'stop-3');
      }
      if (arrived) {
        snap.confirmedArrivalAt = nowIso;
        clearInterval(STATE.gpsTimers[departureId]);
        delete STATE.gpsTimers[departureId];
      }
      snap.updatedAt = nowIso;
      const found = findTourAndDep(departureId);
      if (found) {
        found.dep.pickupStatus = snap.pickupStatus;
        if (arrived) found.dep.guideArrivedAt = nowIso;
      }
      notifyPickupListeners(departureId);
    };

    emitPoint(0);
    STATE.gpsTimers[departureId] = setInterval(() => {
      stepIdx += 1;
      emitPoint(stepIdx);
    }, intervalMs);

    return { started: true, departureId, speed, stops: coords.length };
  },

  triggerArrivalCalls(departureId: string, stopId = CONTRACT_FIXTURES.departureRoute.stops[2]?.id ?? '13131313-1313-4131-8131-131313131303'): VoiceCampaignDto {
    const existing = STATE.voiceCampaigns.find((c) => c.departureId === departureId && c.stopId === stopId);
    if (existing) {
      return existing;
    }

    const found = findTourAndDep(departureId);
    const tourTitle = found?.tour.title ?? 'Alleppey Backwater Boat Tour';
    const stopName = found?.tour.pickupPointName ?? 'Finishing Point Jetty (Pickup)';
    const etaMinutes = Math.max(1, STATE.pickups[departureId]?.etaMinutes ?? 4);
    const templates = buildVoiceTemplates(tourTitle, stopName, etaMinutes);
    const nowIso = new Date().toISOString();

    const ananyaPref = this.getVoicePreferences(DEMO_IDS.users.touristAnanya);
    const ananyaConsented = Boolean(ananyaPref.voiceCallConsent && ananyaPref.phoneE164);
    const ananyaCallId = `call-${crypto.randomUUID().slice(0, 8)}`;

    const calls: VoiceCampaignCallRowDto[] = [
      {
        callId: ananyaCallId,
        bookingId: DEMO_IDS.bookings.ananyaMunnarConfirmed,
        userId: DEMO_IDS.users.touristAnanya,
        guestName: 'Ananya Nair',
        maskedPhone: ananyaPref.maskedPhone,
        language: ananyaPref.preferredLanguage,
        status: ananyaConsented ? 'RINGING' : 'SKIPPED_NO_CONSENT',
        attempts: ananyaConsented ? 1 : 0,
        response: 'NONE',
        fallbackChannel: ananyaConsented ? 'NONE' : 'PUSH',
        updatedAt: nowIso,
      },
      {
        callId: `call-${crypto.randomUUID().slice(0, 8)}`,
        bookingId: 'b-seed-liam',
        userId: DEMO_IDS.users.touristLiam,
        guestName: 'Liam Mercer',
        maskedPhone: '+33*****5678',
        language: 'fr',
        status: 'ANSWERED',
        attempts: 1,
        response: 'COMING',
        fallbackChannel: 'NONE',
        updatedAt: nowIso,
      },
      {
        callId: `call-${crypto.randomUUID().slice(0, 8)}`,
        bookingId: 'b-seed-meera',
        userId: 'u-seed-meera',
        guestName: 'Kavya Menon',
        maskedPhone: '+91*****7821',
        language: 'ml',
        status: 'ANSWERED',
        attempts: 1,
        response: 'NEED_MORE_TIME',
        fallbackChannel: 'NONE',
        updatedAt: nowIso,
      },
      {
        callId: `call-${crypto.randomUUID().slice(0, 8)}`,
        bookingId: 'b-seed-rohan',
        userId: 'u-seed-rohan',
        guestName: 'Rohan Sharma',
        maskedPhone: '+91*****9012',
        language: 'hi',
        status: 'NO_ANSWER',
        attempts: 2,
        response: 'NONE',
        fallbackChannel: 'SMS',
        updatedAt: nowIso,
      },
      {
        callId: `call-${crypto.randomUUID().slice(0, 8)}`,
        bookingId: 'b-seed-busy',
        userId: 'u-seed-busy',
        guestName: 'Divya Krishnan',
        maskedPhone: '+91*****4419',
        language: 'en',
        status: 'BUSY',
        attempts: 1,
        response: 'NONE',
        fallbackChannel: 'PUSH',
        updatedAt: nowIso,
      },
      {
        callId: `call-${crypto.randomUUID().slice(0, 8)}`,
        bookingId: 'b-seed-opted',
        userId: 'u-seed-opted',
        guestName: 'Arvind Patel',
        maskedPhone: '+91*****3301',
        language: 'en',
        status: 'OPTED_OUT',
        attempts: 0,
        response: 'NONE',
        fallbackChannel: 'SMS',
        updatedAt: nowIso,
      },
      {
        callId: `call-${crypto.randomUUID().slice(0, 8)}`,
        bookingId: 'b-seed-quiet',
        userId: 'u-seed-quiet',
        guestName: 'Elena Costa',
        maskedPhone: '+44*****8820',
        language: 'en',
        status: 'SKIPPED_QUIET_HOURS',
        attempts: 0,
        response: 'NONE',
        fallbackChannel: 'PUSH',
        updatedAt: nowIso,
      },
      {
        callId: `call-${crypto.randomUUID().slice(0, 8)}`,
        bookingId: 'b-seed-queued',
        userId: 'u-seed-queued',
        guestName: 'Suresh Iyer',
        maskedPhone: '+91*****6109',
        language: 'ml',
        status: 'QUEUED',
        attempts: 0,
        response: 'NONE',
        fallbackChannel: 'NONE',
        updatedAt: nowIso,
      },
      {
        callId: `call-${crypto.randomUUID().slice(0, 8)}`,
        bookingId: 'b-seed-failed',
        userId: 'u-seed-failed',
        guestName: 'Claire Moreau',
        maskedPhone: '+33*****2240',
        language: 'fr',
        status: 'FAILED',
        attempts: 2,
        response: 'NONE',
        fallbackChannel: 'SMS',
        updatedAt: nowIso,
      },
    ];

    const campaignId = `camp-${crypto.randomUUID().slice(0, 8)}`;
    const campaign = recomputeCampaignCounts({
      campaignId,
      departureId,
      tourTitle,
      stopId,
      stopName,
      mode: 'MOCK',
      startedAt: nowIso,
      completedAt: null,
      totalTargeted: calls.length,
      answeredCount: 0,
      comingCount: 0,
      needMoreTimeCount: 0,
      failedCount: 0,
      scriptTemplates: templates,
      calls,
    });
    STATE.voiceCampaigns.unshift(campaign);

    if (ananyaConsented) {
      STATE.incomingCall = {
        callId: ananyaCallId,
        campaignId,
        departureId,
        stopId,
        stopName,
        tourTitle,
        etaMinutes,
        mode: 'MOCK',
        providerCallId: null,
        maskedPhone: ananyaPref.maskedPhone,
        language: ananyaPref.preferredLanguage,
        transcript: templates[ananyaPref.preferredLanguage],
        status: 'RINGING',
        response: 'NONE',
        createdAt: nowIso,
      };
    }

    STATE.sinkMessages.unshift({
      id: crypto.randomUUID(),
      channel: 'MOCK_SMS',
      recipient: '+91*****9012',
      subject: `SIMULATION Fallback SMS — ${tourTitle}`,
      body: templates.hi,
      sentAt: nowIso,
    });

    STATE.notifications.unshift({
      id: crypto.randomUUID(),
      user_id: DEMO_IDS.users.touristAnanya,
      title: `Arrival Call Preview (${ananyaConsented ? 'SIMULATION RINGING' : 'NO CONSENT FALLBACK'})`,
      body: templates[ananyaPref.preferredLanguage],
      created_at: nowIso,
    });

    notifyVoiceListeners();
    return campaign;
  },

  triggerWeatherCancellationCalls(
    departureId: string,
    reason = 'Unclear and unsafe weather conditions',
    cancelTrip = true,
  ): VoiceCampaignDto {
    const existing = STATE.voiceCampaigns.find(
      (c) => c.departureId === departureId && c.campaignKind === 'WEATHER_CANCELLATION',
    );
    if (existing) {
      return existing;
    }

    const found = findTourAndDep(departureId);
    const tourTitle = found?.tour.title ?? 'Alleppey Backwater Boat Tour';
    const stopId = CONTRACT_FIXTURES.departureRoute.stops[0]?.id ?? '13131313-1313-4131-8131-131313131301';
    const stopName = found?.tour.pickupPointName ?? 'Punnamada Finishing Point';
    const templates = buildWeatherCancellationTemplates(tourTitle, reason);
    const nowIso = new Date().toISOString();

    if (cancelTrip && found) {
      found.dep.status = 'CANCELLED';
      for (const bk of STATE.bookings) {
        if (bk.departureId === departureId && (bk.status === 'CONFIRMED' || bk.status === 'PENDING_PAYMENT')) {
          bk.status = 'CANCELLED';
          if (bk.ticket) bk.ticket.status = 'REVOKED';
        }
      }
      STATE.notifications.unshift({
        id: crypto.randomUUID(),
        user_id: DEMO_IDS.users.touristAnanya,
        title: `Trip Cancelled (Unclear Weather) — ${tourTitle}`,
        body: `${reason}. Tap to reschedule to an alternate departure or claim an instant refund.`,
        created_at: nowIso,
      });
      STATE.auditLogs.unshift({
        id: crypto.randomUUID(),
        actor_role: 'ADMIN',
        action: 'ADMIN_WEATHER_CANCEL_CALL',
        target_type: 'DEPARTURE',
        target_id: departureId,
        created_at: nowIso,
      });
    }

    const ananyaPref = this.getVoicePreferences(DEMO_IDS.users.touristAnanya);
    const ananyaConsented = Boolean(ananyaPref.voiceCallConsent && ananyaPref.phoneE164);
    const ananyaCallId = `call-${crypto.randomUUID().slice(0, 8)}`;

    const calls: VoiceCampaignCallRowDto[] = [
      {
        callId: ananyaCallId,
        bookingId:
          STATE.bookings.find((b) => b.userId === DEMO_IDS.users.touristAnanya && b.departureId === departureId)?.id ??
          DEMO_IDS.bookings.ananyaMunnarConfirmed,
        userId: DEMO_IDS.users.touristAnanya,
        guestName: 'Ananya Nair',
        maskedPhone: ananyaPref.maskedPhone,
        language: ananyaPref.preferredLanguage,
        status: ananyaConsented ? 'RINGING' : 'SKIPPED_NO_CONSENT',
        attempts: ananyaConsented ? 1 : 0,
        response: 'NONE',
        fallbackChannel: ananyaConsented ? 'NONE' : 'SMS',
        updatedAt: nowIso,
      },
      {
        callId: `call-${crypto.randomUUID().slice(0, 8)}`,
        bookingId: 'b-wx-chloe',
        userId: '11111111-1111-4111-8111-111111111103',
        guestName: 'Chloe Dubois',
        maskedPhone: '+33*****1009',
        language: 'fr',
        status: 'ANSWERED',
        attempts: 1,
        response: 'COMING',
        fallbackChannel: 'NONE',
        updatedAt: nowIso,
      },
      {
        callId: `call-${crypto.randomUUID().slice(0, 8)}`,
        bookingId: 'b-wx-kavya',
        userId: 'u-seed-meera',
        guestName: 'Kavya Menon',
        maskedPhone: '+91*****7821',
        language: 'ml',
        status: 'ANSWERED',
        attempts: 1,
        response: 'NEED_MORE_TIME',
        fallbackChannel: 'NONE',
        updatedAt: nowIso,
      },
      {
        callId: `call-${crypto.randomUUID().slice(0, 8)}`,
        bookingId: 'b-wx-rohan',
        userId: 'u-seed-rohan',
        guestName: 'Rohan Sharma',
        maskedPhone: '+91*****9012',
        language: 'hi',
        status: 'NO_ANSWER',
        attempts: 2,
        response: 'NONE',
        fallbackChannel: 'SMS',
        updatedAt: nowIso,
      },
      {
        callId: `call-${crypto.randomUUID().slice(0, 8)}`,
        bookingId: 'b-wx-liam',
        userId: DEMO_IDS.users.touristLiam,
        guestName: 'Liam Mercer',
        maskedPhone: '+91*****1008',
        language: 'en',
        status: 'SKIPPED_NO_CONSENT',
        attempts: 0,
        response: 'NONE',
        fallbackChannel: 'PUSH',
        updatedAt: nowIso,
      },
    ];

    const campaignId = `camp-${crypto.randomUUID().slice(0, 8)}`;
    const campaign = recomputeCampaignCounts({
      campaignId,
      departureId,
      tourTitle,
      stopId,
      stopName,
      campaignKind: 'WEATHER_CANCELLATION',
      triggerReason: 'WEATHER_UNCLEAR',
      cancellationReason: reason,
      mode: 'MOCK',
      startedAt: nowIso,
      completedAt: nowIso,
      totalTargeted: calls.length,
      answeredCount: 0,
      comingCount: 0,
      needMoreTimeCount: 0,
      failedCount: 0,
      scriptTemplates: templates,
      calls,
    });
    STATE.voiceCampaigns.unshift(campaign);

    STATE.alerts.unshift({
      id: crypto.randomUUID(),
      departure_id: departureId,
      alert_type: 'WEATHER_MASS_CALL',
      severity: 'WARNING',
      message: `Admin launched Weather Cancellation Mass Call for ${tourTitle} (${reason}).`,
      created_at: nowIso,
    });

    if (ananyaConsented) {
      STATE.incomingCall = {
        callId: ananyaCallId,
        campaignId,
        departureId,
        stopId,
        stopName,
        tourTitle,
        etaMinutes: 0,
        callKind: 'WEATHER_CANCELLATION',
        cancellationReason: reason,
        mode: 'MOCK',
        providerCallId: null,
        maskedPhone: ananyaPref.maskedPhone,
        language: ananyaPref.preferredLanguage,
        transcript: templates[ananyaPref.preferredLanguage],
        status: 'RINGING',
        response: 'NONE',
        createdAt: nowIso,
      };
    }

    STATE.sinkMessages.unshift({
      id: crypto.randomUUID(),
      channel: 'MOCK_SMS',
      recipient: '+91*****9012',
      subject: `SIMULATION Weather Cancellation Notice — ${tourTitle}`,
      body: templates.hi,
      sentAt: nowIso,
    });

    notifyVoiceListeners();
    return campaign;
  },

  getIncomingCallPreview(): IncomingCallPreviewDto | null {
    return STATE.incomingCall ? { ...STATE.incomingCall } : null;
  },

  dismissIncomingCall() {
    if (STATE.incomingCall) {
      const call = STATE.incomingCall;
      for (const camp of STATE.voiceCampaigns) {
        const row = camp.calls.find((c) => c.callId === call.callId);
        if (row && row.status === 'RINGING') {
          row.status = 'NO_ANSWER';
          row.fallbackChannel = 'PUSH';
          row.updatedAt = new Date().toISOString();
          Object.assign(camp, recomputeCampaignCounts(camp));
        }
      }
      STATE.notifications.unshift({
        id: crypto.randomUUID(),
        user_id: DEMO_IDS.users.touristAnanya,
        title: `Missed Arrival Call (SIMULATION) — ${call.tourTitle}`,
        body: call.transcript,
        created_at: new Date().toISOString(),
      });
      STATE.incomingCall = null;
      notifyVoiceListeners();
    }
    return { dismissed: true };
  },

  respondToVoiceCall(callId: string, response: Exclude<CallResponse, 'NONE'>) {
    const nowIso = new Date().toISOString();
    let updatedCall: VoiceCampaignCallRowDto | null = null;
    for (const camp of STATE.voiceCampaigns) {
      const row = camp.calls.find((c) => c.callId === callId);
      if (row) {
        row.status = 'ANSWERED';
        row.response = response;
        row.updatedAt = nowIso;
        updatedCall = { ...row };
        Object.assign(camp, recomputeCampaignCounts(camp));
      }
    }
    if (STATE.incomingCall?.callId === callId) {
      STATE.incomingCall = null;
    }
    if (response === 'NEED_MORE_TIME') {
      STATE.alerts.unshift({
        id: crypto.randomUUID(),
        departure_id: DEMO_IDS.departures.alleppeyMorning,
        alert_type: 'GUEST_NEED_MORE_TIME',
        severity: 'WARNING',
        message: `${updatedCall?.guestName ?? 'Guest'} (${updatedCall?.maskedPhone ?? '+91*****1234'}) pressed 2 ("I need more time") during arrival call.`,
        created_at: nowIso,
      });
    }
    notifyVoiceListeners();
    return { callId, response, status: 'ANSWERED', updatedAt: nowIso };
  },

  listVoiceCampaigns(): VoiceCampaignDto[] {
    return STATE.voiceCampaigns.map((c) => recomputeCampaignCounts(c));
  },

  retryFailedVoiceCalls(campaignId: string): VoiceCampaignDto {
    const idx = STATE.voiceCampaigns.findIndex((c) => c.campaignId === campaignId);
    if (idx === -1) throw new Error('Campaign not found');
    const camp = STATE.voiceCampaigns[idx];
    const nowIso = new Date().toISOString();
    for (const row of camp.calls) {
      if (row.status === 'FAILED' || row.status === 'BUSY' || row.status === 'NO_ANSWER') {
        row.attempts += 1;
        row.updatedAt = nowIso;
        if (row.status === 'BUSY') {
          row.status = 'ANSWERED';
          row.response = 'COMING';
          row.fallbackChannel = 'NONE';
        } else {
          row.fallbackChannel = 'SMS';
        }
      }
    }
    STATE.voiceCampaigns[idx] = recomputeCampaignCounts(camp);
    notifyVoiceListeners();
    return STATE.voiceCampaigns[idx];
  },

  getGuideAlertsSummary(departureId: string): GuideAlertsSummaryDto {
    const camp = STATE.voiceCampaigns.find((c) => c.departureId === departureId) ?? STATE.voiceCampaigns[0];
    if (!camp) {
      return {
        departureId,
        stopName: 'Finishing Point Jetty (Pickup)',
        answeredCount: 0,
        comingCount: 0,
        needMoreTimeCount: 0,
        notReachedCount: 0,
        needMoreTimeGuests: [],
      };
    }
    const recomputed = recomputeCampaignCounts(camp);
    const needGuests = recomputed.calls
      .filter((c) => c.response === 'NEED_MORE_TIME')
      .map((c) => ({
        callId: c.callId,
        bookingId: c.bookingId,
        guestName: c.guestName,
        maskedPhone: c.maskedPhone,
        language: c.language,
        graceGranted: STATE.graceGrantedCalls.has(c.callId),
      }));
    return {
      departureId,
      stopName: recomputed.stopName,
      answeredCount: recomputed.answeredCount,
      comingCount: recomputed.comingCount,
      needMoreTimeCount: recomputed.needMoreTimeCount,
      notReachedCount: recomputed.calls.filter((c) => ['NO_ANSWER', 'BUSY', 'FAILED'].includes(c.status)).length,
      needMoreTimeGuests: needGuests,
    };
  },

  grantWaitGrace(departureId: string, callId: string) {
    STATE.graceGrantedCalls.add(callId);
    const nowIso = new Date().toISOString();
    STATE.notifications.unshift({
      id: crypto.randomUUID(),
      user_id: DEMO_IDS.users.touristAnanya,
      title: 'Guide Waiting +3 Minutes',
      body: 'Your boat guide acknowledged your request and will hold at the jetty for 3 extra minutes.',
      created_at: nowIso,
    });
    notifyVoiceListeners();
    return { departureId, callId, graceGranted: true, waitMinutes: 3 };
  },
};
