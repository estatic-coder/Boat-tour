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
import type {
  CallResponse,
  GuideAlertsSummaryDto,
  IncomingCallPreviewDto,
  VoiceCampaignDto,
  VoicePreferencesDto,
} from './v2-1-types.js';

export type ApiMode = 'mock' | 'real';
export type OpenApiSchemas = components['schemas'];
export type DepartureHealthDto = OpenApiSchemas['DepartureHealth'];
export type WeatherGuardPreferenceDto = OpenApiSchemas['WeatherGuardPreference'];
export type DecisionReceiptDto = OpenApiSchemas['DecisionReceipt'];
export type VerifyChainResponseDto = OpenApiSchemas['VerifyChainResponse'];
export type ConciergeQueryResponseDto = OpenApiSchemas['ConciergeQueryResponse'];
export type WaitlistEntryDto = OpenApiSchemas['WaitlistEntry'];
export type WaitlistOfferDto = OpenApiSchemas['WaitlistOffer'];
export type RecoveryMetricsDto = OpenApiSchemas['RecoveryMetrics'];
export type GuideReplacementDto = OpenApiSchemas['GuideReplacement'];
export type OfflineBundleDto = OpenApiSchemas['OfflineBundle'];
export type PublicKeyResponseDto = OpenApiSchemas['PublicKeyResponse'];
export type CheckinSyncRequestDto = OpenApiSchemas['CheckinSyncRequest'];
export type CheckinSyncResponseDto = OpenApiSchemas['CheckinSyncResponse'];
export type ShareLinkDto = OpenApiSchemas['ShareLink'];
export type PickupShareStatusDto = OpenApiSchemas['PickupShareStatus'];
export type DepartureRouteDto = OpenApiSchemas['DepartureRoute'];
export type DepartureTripDto = OpenApiSchemas['DepartureTrip'];
export type OpenApiVoicePreferencesDto = OpenApiSchemas['VoicePreferences'];
export type OpenApiVoiceCampaignDto = OpenApiSchemas['VoiceCampaign'];
export type OpenApiVoiceCampaignDetailDto = OpenApiSchemas['VoiceCampaignDetail'];
export type OpenApiGuideAlertsSummaryDto = OpenApiSchemas['GuideAlertsSummary'];
export type OpenApiGuideCallResponseDto = OpenApiSchemas['GuideCallResponse'];

export function getApiMode(): ApiMode {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const raw = metaEnv?.VITE_API_MODE ?? (typeof process !== 'undefined' ? process.env.VITE_API_MODE : undefined);
  return raw === 'real' ? 'real' : 'mock';
}

export function getBffBaseUrl(override?: string): string {
  if (override) return override;
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const configured = metaEnv?.VITE_BFF_URL;
  if (configured && configured !== 'auto') return configured;
  if (typeof window !== 'undefined' && window.location?.hostname) {
    const host = window.location.hostname;
    if (host !== 'localhost' && host !== '127.0.0.1') {
      return `${window.location.protocol}//${host}:3000/api/v1`;
    }
  }
  return 'http://localhost:3000/api/v1';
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
    if (res.status === 401 && !url.includes('/auth/login') && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('ke:auth-expired'));
    }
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
      if (filters.location) qs.set('location', filters.location);
      if (filters.availableOnly) qs.set('availableOnly', 'true');
      if (filters.date) qs.set('date', filters.date);
      return realFetch<{ tours: TourSummary[]; cacheHit: boolean }>(`${base}/tours?${qs.toString()}`);
    },

    async getTourDetail(tourId: string) {
      if (mode === 'mock') return mockBackend.getTourDetail(tourId);
      return realFetch<TourSummary>(`${base}/tours/${tourId}`);
    },

    async listBookings(user?: { id: string; email: string; fullName: string; role: Role }) {
      if (mode === 'mock') {
        return mockBackend.listBookings(
          user ?? { id: '11111111-1111-4111-8111-111111111101', email: 'tourist@demo.test', fullName: 'Ananya Nair', role: 'TOURIST' },
        );
      }
      return realFetch<BookingResponse[]>(`${base}/bookings`, { headers: authHeaders });
    },

    async createBooking(
      body: {
        departureId: string;
        seats: number;
        paymentMethod: 'MOCK_UPI' | 'MOCK_CARD';
        simulatePaymentFailure?: boolean;
        phoneE164?: string | null;
        preferredLanguage?: 'en' | 'ml' | 'hi' | 'fr';
        voiceCallConsent?: boolean;
      },
      idempotencyKey: string,
      user?: { id: string; email: string; fullName: string; role: Role },
    ) {
      if (mode === 'mock') {
        return mockBackend.createBooking({
          ...body,
          idempotencyKey,
          user: user ?? { id: '11111111-1111-4111-8111-111111111101', email: 'tourist@demo.test', fullName: 'Ananya Nair', role: 'TOURIST' },
        });
      }
      const { phoneE164, ...restBody } = body;
      return realFetch<BookingResponse>(`${base}/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey, ...authHeaders },
        body: JSON.stringify(phoneE164 ? { ...restBody, phoneE164 } : restBody),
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
        onCancellation?: () => void;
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

    async markReady(departureId: string) {
      if (mode === 'mock') return { ok: true, departureId };
      return { ok: true, departureId };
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

    // ===== V2 Stage 0b Endpoints (F1-F3, F5-F9) =====
    async getDepartureHealth(departureId: string): Promise<DepartureHealthDto> {
      if (mode === 'mock') return mockBackend.getDepartureHealth(departureId) as unknown as DepartureHealthDto;
      return realFetch<DepartureHealthDto>(`${base}/departures/${departureId}/health`);
    },

    async setWeatherGuard(
      bookingId: string,
      fallback: 'RESCHEDULE' | 'REFUND',
      preferredDepartureId?: string,
      userId?: string,
    ): Promise<WeatherGuardPreferenceDto> {
      if (mode === 'mock') {
        return mockBackend.setWeatherGuard(bookingId, userId ?? '11111111-1111-4111-8111-111111111101', fallback, preferredDepartureId);
      }
      const saved = await realFetch<WeatherGuardPreferenceDto>(`${base}/bookings/${bookingId}/weather-guard`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ fallback, preferredDepartureId }),
      });
      try { localStorage.setItem('ke_guard_'+bookingId, JSON.stringify(saved)); } catch { /* optional offline copy */ }
      return saved;
    },

    getWeatherGuardMockPref(bookingId: string) {
      if (mode === 'mock') return mockBackend.getWeatherGuard(bookingId);
      try { return JSON.parse(localStorage.getItem('ke_guard_'+bookingId) ?? 'null') as WeatherGuardPreferenceDto|null; }
      catch { return null; }
    },

    async receiptForBooking(bookingId:string):Promise<DecisionReceiptDto> {
      if(mode==='mock') {
        const [decision] = await this.listAdminWeatherDecisions();
        return this.getDecisionReceipt(decision.id ?? decision.decisionId);
      }
      const notices = await this.listNotifications();
      const link = notices.find(n => n.bookingId === bookingId && n.body.includes('decisionId='));
      const id = link?.body.match(/decisionId=([a-f0-9-]{36})/i)?.[1];
      if(!id) throw new Error('Receipt is not available yet. Please retry shortly.');
      return this.getDecisionReceipt(id);
    },

    async getDecisionReceipt(decisionId: string): Promise<DecisionReceiptDto> {
      if (mode === 'mock') return mockBackend.getDecisionReceipt(decisionId) as unknown as DecisionReceiptDto;
      return realFetch<DecisionReceiptDto>(`${base}/decisions/${decisionId}/receipt`, { headers: authHeaders });
    },

    async verifyDecisionChain(simulateTamper = false): Promise<VerifyChainResponseDto> {
      if (mode === 'mock') return mockBackend.verifyDecisionChain(simulateTamper) as VerifyChainResponseDto;
      return realFetch<VerifyChainResponseDto>(`${base}/decisions/verify-chain`, { headers: authHeaders });
    },

    async queryConcierge(query: string, language?: string): Promise<ConciergeQueryResponseDto> {
      if (mode === 'mock') return mockBackend.queryConcierge(query, language) as unknown as ConciergeQueryResponseDto;
      return realFetch<ConciergeQueryResponseDto>(`${base}/concierge/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ query, language }),
      });
    },

    async joinWaitlist(departureId: string, seats = 1, userId?: string): Promise<WaitlistEntryDto> {
      if (mode === 'mock') return mockBackend.joinWaitlist(userId ?? '11111111-1111-4111-8111-111111111101', departureId, seats) as WaitlistEntryDto;
      return realFetch<WaitlistEntryDto>(`${base}/waitlist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ departureId, seats }),
      });
    },

    async listWaitlistOffers(): Promise<WaitlistOfferDto[]> {
      if (mode === 'mock') return mockBackend.listWaitlistOffers() as unknown as WaitlistOfferDto[];
      return realFetch<WaitlistOfferDto[]>(`${base}/waitlist/offers`, { headers: authHeaders });
    },

    async acceptWaitlistOffer(offerId: string, idempotencyKey: string): Promise<WaitlistOfferDto> {
      if (mode === 'mock') return mockBackend.acceptWaitlistOffer(offerId) as WaitlistOfferDto;
      return realFetch<WaitlistOfferDto>(`${base}/waitlist/offers/${offerId}/accept`, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey, ...authHeaders },
      });
    },

    async declineWaitlistOffer(offerId: string): Promise<WaitlistOfferDto> {
      if (mode === 'mock') return mockBackend.declineWaitlistOffer(offerId) as WaitlistOfferDto;
      return realFetch<WaitlistOfferDto>(`${base}/waitlist/offers/${offerId}/decline`, {
        method: 'POST',
        headers: authHeaders,
      });
    },

    async getRecoveryMetrics(): Promise<RecoveryMetricsDto> {
      if (mode === 'mock') return mockBackend.getRecoveryMetrics() as unknown as RecoveryMetricsDto;
      return realFetch<RecoveryMetricsDto>(`${base}/admin/recovery-metrics`, { headers: authHeaders });
    },

    async listGuideReplacements(departureId: string): Promise<GuideReplacementDto[]> {
      if (mode === 'mock') return mockBackend.listGuideReplacements(departureId) as unknown as GuideReplacementDto[];
      return realFetch<GuideReplacementDto[]>(`${base}/admin/departures/${departureId}/guide-replacements`, { headers: authHeaders });
    },

    async approveGuideReplacement(departureId: string, recommendationId: string): Promise<GuideReplacementDto> {
      if (mode === 'mock') return mockBackend.approveGuideReplacement(departureId, recommendationId) as GuideReplacementDto;
      return realFetch<GuideReplacementDto>(
        `${base}/admin/departures/${departureId}/guide-replacements/${recommendationId}/approve`,
        { method: 'POST', headers: authHeaders },
      );
    },

    async getGuideOfflineBundle(): Promise<OfflineBundleDto> {
      if (mode === 'mock') return mockBackend.getGuideOfflineBundle() as unknown as OfflineBundleDto;
      return realFetch<OfflineBundleDto>(`${base}/guide/offline-bundle`, { headers: authHeaders });
    },

    async getTicketPublicKey(): Promise<PublicKeyResponseDto> {
      if (mode === 'mock') return mockBackend.getPublicKey() as PublicKeyResponseDto;
      return realFetch<PublicKeyResponseDto>(`${base}/tickets/public-key`, { headers: authHeaders });
    },

    async syncOfflineCheckins(
      req: {
        deviceId: string;
        entries: Array<{
          ticketId: string;
          departureId: string;
          checkedInAt: string;
          kid: string;
          signature: string;
          qrPayload?: string;
        }>;
      },
    ): Promise<CheckinSyncResponseDto> {
      if (mode === 'mock') return mockBackend.syncOfflineCheckins(req) as unknown as CheckinSyncResponseDto;
      const payload: CheckinSyncRequestDto = {
        deviceId: req.deviceId,
        entries: req.entries.map(({ ticketId, departureId, checkedInAt, kid, signature }) => ({
          ticketId,
          departureId,
          checkedInAt,
          kid,
          signature,
        })),
      };
      return realFetch<CheckinSyncResponseDto>(`${base}/guide/checkins/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(payload),
      });
    },

    async createShareLink(bookingId: string, expiresInMinutes = 240): Promise<ShareLinkDto> {
      if (mode === 'mock') return mockBackend.createShareLink(bookingId, expiresInMinutes);
      return realFetch<ShareLinkDto>(`${base}/bookings/${bookingId}/share-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ expiresInMinutes }),
      });
    },

    async getSharePickupStatus(shareToken: string): Promise<PickupShareStatusDto> {
      if (mode === 'mock') {
        try {
          return mockBackend.getSharePickupStatus(shareToken) as PickupShareStatusDto;
        } catch (err: any) {
          throw new ApiClientError(err?.message ?? 'Invalid share link', err?.status ?? 410, err?.code ?? 'SHARE_LINK_EXPIRED');
        }
      }
      return realFetch<PickupShareStatusDto>(`${base}/share/${shareToken}`);
    },

    // ===== V2.1 Stage 0c Endpoints (contracts-v2.1 F10 + F11) =====
    async getDepartureRoute(departureId: string): Promise<DepartureRouteDto> {
      if (mode === 'mock') return mockBackend.getDepartureRoute(departureId) as DepartureRouteDto;
      return realFetch<DepartureRouteDto>(`${base}/departures/${departureId}/route`);
    },

    async getDepartureTrip(departureId: string): Promise<DepartureTripDto> {
      if (mode === 'mock') return mockBackend.getDepartureTrip(departureId) as DepartureTripDto;
      return realFetch<DepartureTripDto>(`${base}/departures/${departureId}/trip`);
    },

    subscribeVoiceEvents(cb: () => void): () => void {
      if (mode === 'mock') return mockBackend.subscribeVoiceEvents(cb);
      return () => undefined;
    },

    async getVoicePreferences(userId?: string): Promise<VoicePreferencesDto> {
      if (mode === 'mock') return mockBackend.getVoicePreferences(userId ?? '11111111-1111-4111-8111-111111111101');
      const res = await realFetch<OpenApiVoicePreferencesDto>(`${base}/users/me/voice-preferences`, { headers: authHeaders });
      return {
        userId: res.userId,
        phoneE164: null,
        maskedPhone: res.phoneE164Masked ?? 'Not provided',
        preferredLanguage: res.preferredLanguage,
        voiceCallConsent: res.voiceCallConsent,
        quietHoursHonor: true,
      };
    },

    async updateVoicePreferences(
      patch: { phoneE164?: string | null; preferredLanguage?: 'en' | 'ml' | 'hi' | 'fr'; voiceCallConsent?: boolean },
      userId?: string,
    ): Promise<VoicePreferencesDto> {
      if (mode === 'mock') {
        return mockBackend.updateVoicePreferences(userId ?? '11111111-1111-4111-8111-111111111101', patch);
      }
      const consentPayload: Record<string, unknown> = {
        voiceCallConsent: Boolean(patch.voiceCallConsent),
        preferredLanguage: patch.preferredLanguage ?? 'en',
      };
      if (patch.phoneE164) consentPayload.phoneE164 = patch.phoneE164;
      const res = await realFetch<OpenApiVoicePreferencesDto>(`${base}/me/voice-consent`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(consentPayload),
      });
      return {
        userId: res.userId,
        phoneE164: null,
        maskedPhone: res.phoneE164Masked ?? 'Not provided',
        preferredLanguage: res.preferredLanguage,
        voiceCallConsent: res.voiceCallConsent,
        quietHoursHonor: true,
      };
    },

    async startSail(departureId: string, speed: 1 | 5 | 10 = 10) {
      if (mode === 'mock') return mockBackend.startSail(departureId, speed);
      return realFetch(`${base}/demo/sail`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ departureId, speed }),
      });
    },

    async triggerArrivalCalls(departureId: string, stopId?: string): Promise<VoiceCampaignDto> {
      if (mode === 'mock') return mockBackend.triggerArrivalCalls(departureId, stopId);
      const started = await realFetch<OpenApiSchemas['TriggerArrivalCallsResponse']>(`${base}/demo/trigger-arrival-calls`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(stopId ? { departureId, stopId } : { departureId }),
      });
      const detail = await realFetch<OpenApiVoiceCampaignDetailDto>(`${base}/admin/voice-campaigns/${started.campaignId}`, {
        headers: authHeaders,
      });
      const answered = detail.calls.filter((c) => c.status === 'ANSWERED').length;
      const coming = detail.calls.filter((c) => c.response === 'COMING').length;
      const needMore = detail.calls.filter((c) => c.response === 'NEED_MORE_TIME').length;
      const failed = detail.calls.filter((c) => ['NO_ANSWER', 'BUSY', 'FAILED'].includes(c.status)).length;
      return {
        campaignId: detail.campaign.id,
        departureId: detail.campaign.departureId,
        tourTitle: 'Kerala Excursion',
        stopId: detail.campaign.stopId,
        stopName: 'Pickup Jetty',
        mode: detail.campaign.mode ?? detail.campaign.providerMode,
        startedAt: detail.campaign.startedAt,
        completedAt: detail.campaign.completedAt ?? null,
        totalTargeted: detail.calls.length,
        answeredCount: answered,
        comingCount: coming,
        needMoreTimeCount: needMore,
        failedCount: failed,
        scriptTemplates: {
          en: detail.templatePreview?.en ?? '',
          ml: detail.templatePreview?.ml ?? '',
          hi: detail.templatePreview?.hi ?? '',
          fr: detail.templatePreview?.fr ?? '',
        },
        calls: detail.calls.map((c) => ({
          callId: c.id,
          bookingId: c.bookingId,
          userId: '',
          guestName: `Booking ${c.bookingId.slice(0, 6)}`,
          maskedPhone: c.phoneMasked,
          language: c.language,
          status: c.status,
          attempts: c.attempts,
          response: c.response,
          fallbackChannel: ['NO_ANSWER', 'BUSY', 'FAILED', 'OPTED_OUT'].includes(c.status) ? 'SMS' : 'NONE',
          updatedAt: detail.campaign.startedAt,
        })),
      };
    },

    async getIncomingCallPreview(): Promise<IncomingCallPreviewDto | null> {
      if (mode === 'mock') return mockBackend.getIncomingCallPreview();
      return null;
    },

    async dismissIncomingCall() {
      if (mode === 'mock') return mockBackend.dismissIncomingCall();
      return { dismissed: true };
    },

    async respondToVoiceCall(callId: string, response: Exclude<CallResponse, 'NONE'>, callToken = 'demo-call-token') {
      if (mode === 'mock') return mockBackend.respondToVoiceCall(callId, response);
      return realFetch(`${base}/voice/calls/${callId}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-call-token': callToken, ...authHeaders },
        body: JSON.stringify({ response }),
      });
    },

    async listVoiceCampaigns(): Promise<VoiceCampaignDto[]> {
      if (mode === 'mock') return mockBackend.listVoiceCampaigns();
      const summaries = await realFetch<OpenApiVoiceCampaignDto[]>(`${base}/admin/voice-campaigns`, { headers: authHeaders });
      const details = await Promise.all(
        summaries.map((s) =>
          realFetch<OpenApiVoiceCampaignDetailDto>(`${base}/admin/voice-campaigns/${s.id}`, { headers: authHeaders }).catch(
            () => null,
          ),
        ),
      );
      return details
        .filter((d): d is OpenApiVoiceCampaignDetailDto => Boolean(d))
        .map((detail) => ({
          campaignId: detail.campaign.id,
          departureId: detail.campaign.departureId,
          tourTitle: 'Kerala Excursion',
          stopId: detail.campaign.stopId,
          stopName: 'Pickup Jetty',
          mode: detail.campaign.mode ?? detail.campaign.providerMode,
          startedAt: detail.campaign.startedAt,
          completedAt: detail.campaign.completedAt ?? null,
          totalTargeted: detail.calls.length,
          answeredCount: detail.calls.filter((c) => c.status === 'ANSWERED').length,
          comingCount: detail.calls.filter((c) => c.response === 'COMING').length,
          needMoreTimeCount: detail.calls.filter((c) => c.response === 'NEED_MORE_TIME').length,
          failedCount: detail.calls.filter((c) => ['NO_ANSWER', 'BUSY', 'FAILED'].includes(c.status)).length,
          scriptTemplates: {
            en: detail.templatePreview?.en ?? '',
            ml: detail.templatePreview?.ml ?? '',
            hi: detail.templatePreview?.hi ?? '',
            fr: detail.templatePreview?.fr ?? '',
          },
          calls: detail.calls.map((c) => ({
            callId: c.id,
            bookingId: c.bookingId,
            userId: '',
            guestName: `Booking ${c.bookingId.slice(0, 6)}`,
            maskedPhone: c.phoneMasked,
            language: c.language,
            status: c.status,
            attempts: c.attempts,
            response: c.response,
            fallbackChannel: ['NO_ANSWER', 'BUSY', 'FAILED', 'OPTED_OUT'].includes(c.status) ? 'SMS' : 'NONE',
            updatedAt: detail.campaign.startedAt,
          })),
        }));
    },

    async retryFailedVoiceCalls(campaignId: string): Promise<VoiceCampaignDto> {
      if (mode === 'mock') return mockBackend.retryFailedVoiceCalls(campaignId);
      await realFetch(`${base}/admin/voice-campaigns/${campaignId}/retry-failed`, {
        method: 'POST',
        headers: authHeaders,
      });
      const all = await this.listVoiceCampaigns();
      return all.find((c) => c.campaignId === campaignId) ?? all[0];
    },

    async getGuideAlertsSummary(departureId: string): Promise<GuideAlertsSummaryDto> {
      if (mode === 'mock') return mockBackend.getGuideAlertsSummary(departureId);
      const [summary, responses] = await Promise.all([
        realFetch<OpenApiGuideAlertsSummaryDto>(`${base}/guide/departures/${departureId}/alerts-summary`, { headers: authHeaders }),
        realFetch<OpenApiGuideCallResponseDto[]>(`${base}/guide/departures/${departureId}/call-responses`, { headers: authHeaders }).catch(
          () => [] as OpenApiGuideCallResponseDto[],
        ),
      ]);
      return {
        departureId: summary.departureId,
        stopName: 'Pickup Jetty',
        answeredCount: summary.answered,
        comingCount: summary.coming,
        needMoreTimeCount: summary.needMoreTime,
        notReachedCount: (summary.noAnswer ?? 0) + (summary.failed ?? 0),
        needMoreTimeGuests: responses
          .filter((r) => r.response === 'NEED_MORE_TIME')
          .map((r) => ({
            callId: r.bookingId,
            bookingId: r.bookingId,
            guestName: r.guestFirstName ?? `Guest ${r.bookingId.slice(0, 4)}`,
            maskedPhone: '+91*****',
            language: 'en' as const,
            graceGranted: false,
          })),
      };
    },

    async grantWaitGrace(departureId: string, stopIdOrCallId: string, graceMinutes = 3) {
      if (mode === 'mock') return mockBackend.grantWaitGrace(departureId, stopIdOrCallId);
      return realFetch(`${base}/guide/departures/${departureId}/wait-grace`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ stopId: stopIdOrCallId, graceMinutes }),
      });
    },
  };
}
