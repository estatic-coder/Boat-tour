export const DEMO_IDS = {
  users: {
    touristAnanya: '11111111-1111-4111-8111-111111111101',
    touristLiam: '11111111-1111-4111-8111-111111111102',
    guideArjun: '11111111-1111-4111-8111-111111111201',
    guideMeera: '11111111-1111-4111-8111-111111111202',
    guideJean: '11111111-1111-4111-8111-111111111203',
    adminPriya: '11111111-1111-4111-8111-111111111301',
  },
  guides: {
    arjun: '22222222-2222-4222-8222-222222222201',
    meera: '22222222-2222-4222-8222-222222222202',
    jean: '22222222-2222-4222-8222-222222222203',
  },
  tours: {
    alleppeyBoat: '33333333-3333-4333-8333-333333333301',
    munnarHike: '33333333-3333-4333-8333-333333333302',
    trivandrumWalk: '33333333-3333-4333-8333-333333333303',
  },
  departures: {
    // Primary Alleppey boat departure for demo booking + live pickup + weather rain cancel
    alleppeyMorning: '44444444-4444-4444-8444-444444444401',
    // Safe afternoon / covered canal alternative for one-tap reschedule
    alleppeyCoveredAlt: '44444444-4444-4444-8444-444444444402',
    // Soft-weather Munnar hike needing admin attention (low-confidence / moderate risk)
    munnarSunrise: '44444444-4444-4444-8444-444444444403',
    // Trivandrum city walk with NO guide check-in within 30 mins (for missing-guide alert)
    trivandrumMissingGuide: '44444444-4444-4444-8444-444444444404',
    // Trivandrum afternoon French/English walk
    trivandrumEvening: '44444444-4444-4444-8444-444444444405',
  },
  bookings: {
    liamAlleppeyConfirmed: '55555555-5555-4555-8555-555555555501',
    ananyaMunnarConfirmed: '55555555-5555-4555-8555-555555555502',
  },
} as const;

export const DEMO_CREDENTIALS = {
  tourist: { email: 'tourist@keralatours.demo', password: 'DemoUser!2026', role: 'TOURIST' as const },
  guide: { email: 'guide@keralatours.demo', password: 'DemoGuide!2026', role: 'GUIDE' as const },
  admin: { email: 'admin@keralatours.demo', password: 'DemoAdmin!2026', role: 'ADMIN' as const },
};

export const ALLEPPEY_PICKUP_ROUTE = [
  { lat: 9.4901, lng: 76.3264, label: 'Alleppey KSRTC Bus Stand' },
  { lat: 9.4945, lng: 76.3321, label: 'Mullakkal Temple Junction' },
  { lat: 9.4978, lng: 76.3389, label: 'Canal View Bridge' },
  { lat: 9.5009, lng: 76.3435, label: 'Finishing Point Jetty (Pickup)' },
];

export const MUNNAR_PICKUP_ROUTE = [
  { lat: 10.0889, lng: 77.0595, label: 'Munnar Town Post Office' },
  { lat: 10.1052, lng: 77.0561, label: 'KDH Tea Museum Gate' },
  { lat: 10.1235, lng: 77.0522, label: 'Rajamalai Base Gate (Pickup)' },
];

export const TRIVANDRUM_PICKUP_ROUTE = [
  { lat: 8.4875, lng: 76.9525, label: 'Thampanoor Central' },
  { lat: 8.4839, lng: 76.9462, label: 'East Fort Heritage Arch (Pickup)' },
];
