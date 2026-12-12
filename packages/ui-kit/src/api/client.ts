import type { components } from './generated-openapi.js';
import type {
  AlternativeDeparture,
  BookingResponse,
  CheckinOutcome,
  DemoScenario,
  PickupSnapshot,
  Role,
  TourSummary,
  WeatherEvaluationResponse,
} from '@excursions/shared-types';
import { mockBackend } from './mock-server.js';

export type ApiMode = 'mock' | 'real';
export type OpenApiSchemas = components['schemas'];

export function getApiMode(): ApiMode {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const raw = metaEnv?.VITE_API_MODE ?? (typeof process !== 'undefined' ? process.env.VITE_API_MODE : undefined);
  return raw === 'real' ? 'real' : 'mock';
}

export function getBffBaseUrl(override?: string): string {
  if (override) return override;
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return metaEnv?.VITE_BFF_URL ?? 'http://localhost:3000/api/v1';
}

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code = 'API_ERROR',
  ) {
    super(message);
  }
}

async function realFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  if (!res.ok) {
    const msg = json?.error?.message ?? json?.message ?? `HTTP ${res.status}`;
    const code = json?.error?.code ?? 'HTTP_ERROR';
    throw new ApiClientError(msg, res.status, code);
  }
  return json as T;
}

export function createApiClient(bffUrl?: string, token?: string | null) {
  const mode = getApiMode();
  const base = getBffBaseUrl(bffUrl);
  const authHeaders: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

  return {
    mode,
    async login(email: string, password: string) {
      if (mode === 'mock') return mockBackend.login(email, password);
      return realFetch<{ accessToken: string; user: { id: string; email: string; fullName: string; role: Role } }>(
        `${base}/auth/login`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        },
      );
    },

    async listTours(filters: {
      sameDay?: boolean;
      language?: string;
      category?: string;
      q?: string;
      location?: string;
      availableOnly?: boolean;
      date?: string;
    }) {
      if (mode === 'mock') return mockBackend.listTours(filters);
      const qs = new URLSearchParams();
      if (filters.sameDay) qs.set('sameDay', 'true');
      if (filters.language) qs.set('language', filters.language);
      if (filters.category) qs.set('category', filters.category);
      if (filters.q) qs.set('q', filters.q);
      if (filters.date) qs.set('date', filters.date);
      return realFetch<{ tours: TourSummary[]; cacheHit: boolean }>(`${base}/tours?${qs.toString()}`);
    },

    async getTourDetail(tourId: string) {
      if (mode === 'mock') return mockBackend.getTourDetail(tourId);
      return realFetch<TourSummary & { reviews?: any[] }>(`${base}/tours/${tourId}`);
    },

    async listBookings(user?: { id: string; email: string; fullName: string; role: Role }) {
      if (mode === 'mock') {
        return mockBackend.listBookings(
          user ?? { id: '11111111-1111-4111-8111-111111111101', email: 'tourist@keralatours.demo', fullName: 'Ananya Nair', role: 'TOURIST' },
        );
      }
      return realFetch<BookingResponse[]>(`${base}/bookings`, { headers: authHeaders });
    },

    async createBooking(
      body: { departureId: string; seats: number; paymentMethod: 'MOCK_UPI' | 'MOCK_CARD'; simulatePaymentFailure?: boolean },
      idempotencyKey: string,
      user?: { id: string; email: string; fullName: string; role: Role },
    ) {
      if (mode === 'mock') {
        return mockBackend.createBooking({
          ...body,
          idempotencyKey,
          user: user ?? { id: '11111111-1111-4111-8111-111111111101', email: 'tourist@keralatours.demo', fullName: 'Ananya Nair', role: 'TOURIST' },
        });
      }
      return realFetch<BookingResponse>(`${base}/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey, ...authHeaders },
        body: JSON.stringify(body),
      });
    },

    async findAlternatives(bookingId: string) {
      if (mode === 'mock') return mockBackend.findAlternatives(bookingId);
      return realFetch<AlternativeDeparture[]>(`${base}/bookings/${bookingId}/alternatives`, { headers: authHeaders });
    },

    async rebookOrRefund(bookingId: string, choice: 'REBOOK' | 'REFUND', targetDepartureId: string | undefined, idempotencyKey: string) {
      if (mode === 'mock') return mockBackend.rebookOrRefund({ bookingId, choice, targetDepartureId });
      return realFetch<BookingResponse>(`${base}/bookings/${bookingId}/rebook-or-refund`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey, ...authHeaders },
        body: JSON.stringify({ choice, targetDepartureId }),
      });
    },

    async getPickup(departureId: string) {
      if (mode === 'mock') return mockBackend.getPickup(departureId);
      return realFetch<PickupSnapshot>(`${base}/departures/${departureId}/pickup`);
    },

    subscribePickupStream(
      departureId: string,
      handlers: {
        onOpen?: () => void;
        onSnapshot?: (snap: PickupSnapshot) => void;
        onError?: () => void;
      },
    ): () => void {
      if (mode === 'mock') {
        handlers.onOpen?.();
        return mockBackend.subscribePickup(departureId, (snap) => handlers.onSnapshot?.(snap));
      }
      let closed = false;
      let retryMs = 1500;
      let es: EventSource | null = null;
      let retryTimer: ReturnType<typeof setTimeout> | null = null;

      const connect = () => {
        if (closed) return;
        es = new EventSource(`${base}/departures/${departureId}/pickup/stream`);
        es.onopen = () => {
          retryMs = 1500;
          handlers.onOpen?.();
        };
        es.addEventListener('snapshot', (ev) => {
          handlers.onSnapshot?.(JSON.parse((ev as MessageEvent).data) as PickupSnapshot);
        });
        es.addEventListener('pickup', () => {
          void this.getPickup(departureId).then((snap) => handlers.onSnapshot?.(snap)).catch(() => undefined);
        });
        es.onerror = () => {
          handlers.onError?.();
          es?.close();
          if (!closed) {
            retryTimer = setTimeout(connect, retryMs);
            retryMs = Math.min(10000, retryMs * 2);
          }
        };
      };
      connect();
      return () => {
        closed = true;
        if (retryTimer) clearTimeout(retryTimer);
        es?.close();
      };
    },

    async listGuideDepartures() {
      if (mode === 'mock') return mockBackend.guideDepartures();
      return realFetch<any[]>(`${base}/guide/departures`, { headers: authHeaders });
    },

    async verifyCheckin(departureId: string, qrPayload: string) {
      if (mode === 'mock') return mockBackend.verifyCheckin(departureId, qrPayload);
      return realFetch<{ result: CheckinOutcome; ticketId: string | null; seats: number | null; checkedInAt: string | null }>(
        `${base}/guide/checkin/verify`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({ departureId, qrPayload }),
        },
      );
    },

    async confirmGuideArrived(departureId: string) {
      if (mode === 'mock') return mockBackend.markArrived(departureId);
      return realFetch<PickupSnapshot>(`${base}/guide/departures/${departureId}/arrive`, {
        method: 'POST',
        headers: authHeaders,
      });
    },

    async evaluateWeather(departureId: string, scenario: 'RAIN' | 'HIGH_WIND' | 'ROUGH_SEA' | 'CLEAR') {
      if (mode === 'mock') return mockBackend.injectWeather(departureId, scenario);
      const fixture = scenario === 'CLEAR' ? 'CLEAR_KERALA' : 'SEVERE_ALLEPPEY_SQUALL';
      return realFetch<WeatherEvaluationResponse>(`${base}/admin/weather/evaluate/${departureId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ injectedFixture: fixture, policyAutoCancel: scenario !== 'CLEAR' }),
      });
    },

    async overrideDecision(decisionId: string, action: 'APPROVE_CANCEL' | 'KEEP_ACTIVE', reason: string) {
      if (mode === 'mock') return mockBackend.overrideDecision(decisionId, action, reason);
      return realFetch(`${base}/admin/weather/decisions/${decisionId}/override`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ action, reason }),
      });
    },

    async listAdminWeatherDecisions() {
      if (mode === 'mock') return mockBackend.getAdminDecisions();
      return realFetch<any[]>(`${base}/admin/weather/decisions`, { headers: authHeaders });
    },

    async listAdminAlerts() {
      if (mode === 'mock') return mockBackend.getAdminAlerts();
      return realFetch<any[]>(`${base}/admin/alerts`, { headers: authHeaders });
    },

    async listAuditLogs() {
      if (mode === 'mock') return mockBackend.getAdminAuditLogs();
      return realFetch<any[]>(`${base}/admin/audit-logs`, { headers: authHeaders });
    },

    async listNotifications() {
      if (mode === 'mock') return mockBackend.getNotifications();
      return realFetch<any[]>(`${base}/notifications`, { headers: authHeaders });
    },

    async listSinkMessages() {
      if (mode === 'mock') return mockBackend.getSinkMessages();
      return [];
    },

    async getLegacyStatus() {
      if (mode === 'mock') return mockBackend.getAdminLegacyStatus();
      return realFetch<{ files: any[]; deadLetters: any[] }>(`${base}/admin/legacy/status`, { headers: authHeaders });
    },

    async importLegacyCsv(filename: string, content: string) {
      if (mode === 'mock') return mockBackend.runLegacyImport(filename, content);
      return realFetch(`${base}/admin/legacy/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ filename, content }),
      });
    },

    async triggerDemo(scenario: DemoScenario, departureId?: string) {
      if (mode === 'mock') return mockBackend.triggerDemo(scenario, departureId);
      return realFetch(`${base}/admin/demo/trigger`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ scenario, departureId }),
      });
    },
  };
}
