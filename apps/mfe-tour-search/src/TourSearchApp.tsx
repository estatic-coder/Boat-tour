import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AlternativeDeparture,
  BookingResponse,
  DepartureSummary,
  LanguageCode,
  Role,
  TourSummary,
} from '@excursions/shared-types';
import {
  BoardingPassTicket,
  BottomSheet,
  Button,
  DecisionReceipt,
  EmptyState,
  ErrorState,
  Icon,
  LanguagePicker,
  LoadingCard,
  Modal,
  PhoneConsentField,
  SimulationBadge,
  StatusChip,
  StatusStepper,
  TourCard,
  WeatherSkyCard,
  createApiClient,
  emitAppEvent,
  validateE164Phone,
  type ConciergeQueryResponseDto,
  type DecisionReceiptDto,
  type DepartureHealthDto,
  type ShareLinkDto,
  type WaitlistOfferDto,
} from '@excursions/ui-kit';

export interface TourSearchProps {
  bffUrl: string;
  token?: string | null;
  user?: { id: string; email: string; fullName: string; role: Role } | null;
  userRole?: string | null;
  refreshNonce?: number;
  onOpenPickup?: (departureId: string) => void;
  onOpenShare?: (shareToken: string) => void;
  onRequireLogin?: () => void;
}

interface TourDetailPayload extends TourSummary {
  reviews?: Array<{ authorDisplay: string; rating: number; comment: string; createdAt: string }>;
}

const DESTINATIONS = ['Alleppey', 'Munnar', 'Trivandrum'];
const MULTILINGUAL_QUICK_CHIPS: Array<{ lang: LanguageCode; text: string; query: string }> = [
  { lang: 'en', text: 'Sunrise Backwater Boat', query: 'Alleppey' },
  { lang: 'ml', text: 'ആലപ്പുഴ കായൽ ബോട്ട് യാത്ര', query: 'Alleppey' },
  { lang: 'hi', text: 'मुन्नार चाय पहाड़ी सैर', query: 'Munnar' },
  { lang: 'fr', text: 'Balade patrimoine Trivandrum', query: 'Trivandrum' },
];
const CATEGORY_TABS = [
  { key: '', label: 'All Tours', icon: 'compass' as const },
  { key: 'BOAT', label: 'Boat Trips', icon: 'boat' as const },
  { key: 'HIKE', label: 'Mountain Hikes', icon: 'mountain' as const },
  { key: 'CITY_WALK', label: 'City Walks', icon: 'walk' as const },
];

export const TourSearchApp: React.FC<TourSearchProps> = ({
  bffUrl,
  token,
  user,
  refreshNonce = 0,
  onOpenPickup,
  onOpenShare,
  onRequireLogin,
}) => {
  const api = useMemo(() => createApiClient(bffUrl, token), [bffUrl, token]);

  const [tours, setTours] = useState<TourSummary[]>([]);
  const [cacheHit, setCacheHit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [healthByDep, setHealthByDep] = useState<Record<string, DepartureHealthDto>>({});
  const [detailHealth, setDetailHealth] = useState<DepartureHealthDto | null>(null);

  // Full search filters + F5 Read-Only Concierge
  const [query, setQuery] = useState('');
  const [conciergePrompt, setConciergePrompt] = useState('');
  const [conciergeBusy, setConciergeBusy] = useState(false);
  const [conciergeResult, setConciergeResult] = useState<ConciergeQueryResponseDto | null>(null);
  const [sameDay, setSameDay] = useState(true);
  const [dateFilter, setDateFilter] = useState('');
  const [timeSlot, setTimeSlot] = useState<'all' | 'morning' | 'afternoon' | 'evening'>('all');
  const [language, setLanguage] = useState<LanguageCode | ''>('');
  const [category, setCategory] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState<'seats' | 'details' | 'guard' | 'pay'>('seats');

  const [detailTour, setDetailTour] = useState<TourDetailPayload | null>(null);
  const [detailImgBroken, setDetailImgBroken] = useState(false);
  const [selectedTour, setSelectedTour] = useState<TourSummary | null>(null);
  const [selectedDep, setSelectedDep] = useState<DepartureSummary | null>(null);
  const [travellerName, setTravellerName] = useState(user?.fullName ?? 'Ananya Nair');
  const [seats, setSeats] = useState(1);
  const [weatherGuardChoice, setWeatherGuardChoice] = useState<'RESCHEDULE' | 'REFUND'>('RESCHEDULE');
  const [countryCode, setCountryCode] = useState('+91');
  const [nationalPhone, setNationalPhone] = useState('');
  const [voiceLanguage, setVoiceLanguage] = useState<LanguageCode>('en');
  const [voiceConsent, setVoiceConsent] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'MOCK_UPI' | 'MOCK_CARD'>('MOCK_UPI');
  const [simulateDecline, setSimulateDecline] = useState(false);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const pendingIdempotencyRef = useRef<string>(crypto.randomUUID());

  const [bookings, setBookings] = useState<BookingResponse[]>([]);
  const [activeBooking, setActiveBooking] = useState<BookingResponse | null>(null);
  const [alternativesByBooking, setAlternativesByBooking] = useState<Record<string, AlternativeDeparture[]>>({});
  const [guardByBooking, setGuardByBooking] = useState<Record<string, { fallback: 'RESCHEDULE' | 'REFUND'; preferredDepartureId?: string | null }>>({});
  const [swapBusyId, setSwapBusyId] = useState<string | null>(null);
  const [swapMsg, setSwapMsg] = useState<string | null>(null);
  const [receiptModal, setReceiptModal] = useState<DecisionReceiptDto | null>(null);
  const [shareModal, setShareModal] = useState<ShareLinkDto | null>(null);
  const [waitlistOffers, setWaitlistOffers] = useState<WaitlistOfferDto[]>([]);
  const [waitlistMsg, setWaitlistMsg] = useState<string | null>(null);

  useEffect(() => {
    if (user?.fullName) setTravellerName(user.fullName);
  }, [user?.fullName]);

  const fetchTours = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.listTours({
        sameDay: dateFilter ? false : sameDay,
        date: dateFilter || undefined,
        language: language || undefined,
        category: category || undefined,
        q: query.trim() || undefined,
        availableOnly,
      });
      const filteredByTime =
        timeSlot === 'all'
          ? data.tours
          : data.tours
              .map((t) => ({
                ...t,
                departures: t.departures.filter((d) => {
                  const hr = new Date(d.startsAt).getHours();
                  if (timeSlot === 'morning') return hr < 12;
                  if (timeSlot === 'afternoon') return hr >= 12 && hr < 17;
                  return hr >= 17;
                }),
              }))
              .filter((t) => t.departures.length > 0);
      setTours(filteredByTime);
      setCacheHit(data.cacheHit);

      // F1: fetch health scores for displayed tours' primary departures
      const depIds = filteredByTime.map((t) => t.departures[0]?.id).filter(Boolean) as string[];
      const healthEntries = await Promise.all(
        depIds.map(async (id) => {
          const h = await api.getDepartureHealth(id).catch(() => null);
          return h ? ([id, h] as const) : null;
        }),
      );
      const nextHealth: Record<string, DepartureHealthDto> = {};
      healthEntries.forEach((item) => {
        if (item) nextHealth[item[0]] = item[1];
      });
      setHealthByDep(nextHealth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load tours');
    } finally {
      setLoading(false);
    }
  }, [api, sameDay, dateFilter, language, category, query, availableOnly, timeSlot]);

  const fetchBookings = useCallback(async () => {
    if (!token) {
      const cached = localStorage.getItem('ke_offline_bookings');
      setBookings(cached ? (JSON.parse(cached) as BookingResponse[]) : []);
      return;
    }
    try {
      const [list, offers] = await Promise.all([
        api.listBookings(user ?? undefined),
        api.listWaitlistOffers().catch(() => []),
      ]);
      setBookings(list);
      setWaitlistOffers(offers);
      localStorage.setItem('ke_offline_bookings', JSON.stringify(list));
      navigator.serviceWorker?.controller?.postMessage({ type: 'CACHE_TICKETS', payload: list });

      const guardMap: Record<string, { fallback: 'RESCHEDULE' | 'REFUND'; preferredDepartureId?: string | null }> = {};
      for (const b of list) {
        const g = api.getWeatherGuardMockPref(b.id);
        if (g) guardMap[b.id] = { fallback: g.fallback, preferredDepartureId: g.preferredDepartureId };
        if ((b.status === 'CANCELLED' || (b.status === 'CONFIRMED' && b.departureStatus === 'CANCELLED'))) {
          const alts = await api.findAlternatives(b.id).catch(() => []);
          setAlternativesByBooking((prev) => ({ ...prev, [b.id]: alts }));
        }
      }
      setGuardByBooking((prev) => ({ ...guardMap, ...prev }));
    } catch {
      const cached = localStorage.getItem('ke_offline_bookings');
      if (cached) setBookings(JSON.parse(cached) as BookingResponse[]);
    }
  }, [api, token, user]);

  useEffect(() => {
    void fetchTours();
  }, [fetchTours, refreshNonce]);

  useEffect(() => {
    void fetchBookings();
  }, [fetchBookings, refreshNonce]);

  const watchedDepartures = [...new Set(bookings.filter(b => b.status === 'CONFIRMED' &&
    b.departureStatus !== 'CANCELLED').map(b => b.departureId))].sort().join(',');
  useEffect(() => {
    if (api.mode !== 'real' || !token || !watchedDepartures) return;
    const stop = watchedDepartures.split(',').map(id => api.subscribePickupStream(id, {
      onCancellation: () => { void fetchBookings(); void fetchTours(); },
    }));
    return () => stop.forEach(close => close());
  }, [api, token, watchedDepartures, fetchBookings, fetchTours]);

  const openDetail = async (tourId: string) => {
    try {
      setDetailImgBroken(false);
      setDetailHealth(null);
      const detail = await api.getTourDetail(tourId);
      setDetailTour(detail);
      const primaryDep = detail.departures?.[0]?.id;
      if (primaryDep) {
        const h = await api.getDepartureHealth(primaryDep).catch(() => null);
        if (h) setDetailHealth(h);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load tour details');
    }
  };

  const openCheckout = (tour: TourSummary, dep: DepartureSummary) => {
    pendingIdempotencyRef.current = crypto.randomUUID();
    setBookingError(null);
    setSelectedTour(tour);
    setSelectedDep(dep);
    setSeats(1);
    setWeatherGuardChoice('RESCHEDULE');
    setCountryCode('+91');
    setNationalPhone('');
    setVoiceLanguage((dep.language as LanguageCode) || 'en');
    setVoiceConsent(false);
    setCheckoutStep('seats');
    emitAppEvent('departure:selected', { departureId: dep.id, tourId: tour.id });
  };

  const handleBook = async () => {
    if (!selectedDep || bookingBusy) return;
    if (!token) {
      onRequireLogin?.();
      return;
    }
    const phoneCheck = validateE164Phone(countryCode, nationalPhone);
    if (!phoneCheck.valid) {
      setBookingError(phoneCheck.error ?? 'Invalid phone number');
      return;
    }
    setBookingBusy(true);
    setBookingError(null);
    try {
      const created = await api.createBooking(
        {
          departureId: selectedDep.id,
          seats,
          paymentMethod,
          simulatePaymentFailure: simulateDecline,
          phoneE164: phoneCheck.e164 ?? undefined,
          preferredLanguage: voiceLanguage,
          voiceCallConsent: Boolean(voiceConsent && phoneCheck.e164),
        },
        pendingIdempotencyRef.current,
        user ?? undefined,
      );
      // F2: persist Weather Guard backup choice (requires explicit confirm tap on cancellation)
      const preferredAltId = weatherGuardChoice === 'RESCHEDULE' ? selectedTour?.departures.find(
        d => d.id !== selectedDep.id && d.language === selectedDep.language && d.status === 'SCHEDULED' &&
          d.seatsRemaining >= created.seats && Date.parse(d.startsAt) > Date.now()
      )?.id : undefined;
      const savedGuard = await api.setWeatherGuard(created.id, weatherGuardChoice, preferredAltId, user?.id).catch(() => null);
      if (savedGuard) setGuardByBooking(prev => ({...prev, [created.id]:savedGuard}));

      setActiveBooking(created);
      setSelectedDep(null);
      setSimulateDecline(false);
      emitAppEvent('booking:confirmed', { booking: created });
      emitAppEvent('notification:received', {
        id: crypto.randomUUID(),
        title: 'Boarding Pass Ready',
        body: `${created.tourTitle ?? 'Tour'} (${created.seats} seat) confirmed · ${savedGuard ? 'Weather Guard saved' : 'Weather Guard could not be saved'}`,
        tone: 'success',
      });
      await fetchTours();
      await fetchBookings();
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Booking failed. Safe to retry.');
    } finally {
      setBookingBusy(false);
    }
  };

  const handleConciergeSearch = async (promptText: string, langHint?: LanguageCode) => {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    setConciergeBusy(true);
    try {
      const res = await api.queryConcierge(trimmed, langHint ?? (language || undefined));
      setConciergeResult(res);
      if (res.structuredFilters?.category) setCategory(res.structuredFilters.category);
      if (res.structuredFilters?.language) setLanguage(res.structuredFilters.language as LanguageCode);
      if (typeof res.structuredFilters?.location === 'string') setQuery(res.structuredFilters.location);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI Concierge unavailable right now.');
    } finally {
      setConciergeBusy(false);
    }
  };

  const handleJoinWaitlist = async (tour: TourSummary, dep: DepartureSummary) => {
    if (!token) {
      onRequireLogin?.();
      return;
    }
    try {
      const entry = await api.joinWaitlist(dep.id, 1, user?.id);
      setWaitlistMsg(`Added to Smart Waitlist (#${entry.position}) for ${tour.title}. We notify you if a seat opens.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join waitlist.');
    }
  };

  const handleWaitlistOffer = async (offerId: string, accept: boolean) => {
    try {
      if (accept) {
        await api.acceptWaitlistOffer(offerId, crypto.randomUUID());
        setWaitlistMsg('Waitlist seat accepted and confirmed!');
      } else {
        await api.declineWaitlistOffer(offerId);
        setWaitlistMsg('Waitlist offer declined; passed to next traveller in queue.');
      }
      await fetchBookings();
      await fetchTours();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process waitlist offer.');
    }
  };

  const handleSharePickup = async (bookingId: string) => {
    try {
      const link = await api.createShareLink(bookingId, 240);
      setShareModal(link);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create pickup share link.');
    }
  };

  const openDecisionReceipt = async (bookingId: string) => {
    try {
      const receipt = await api.receiptForBooking(bookingId);
      setReceiptModal(receipt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load decision receipt.');
    }
  };

  const handleRebookOrRefund = async (
    bookingId: string,
    choice: 'REBOOK' | 'REFUND',
    targetDepartureId?: string,
  ) => {
    if (!token || swapBusyId) return;
    setSwapBusyId(bookingId);
    setSwapMsg(null);
    setError(null);
    try {
      const updated = await api.rebookOrRefund(bookingId, choice, targetDepartureId, crypto.randomUUID());
      setSwapMsg(
        choice === 'REBOOK'
          ? 'Rescheduled in one tap! Your replacement signed QR pass is ready.'
          : 'Full refund issued immediately.',
      );
      if (choice === 'REBOOK') {
        setActiveBooking(updated);
        emitAppEvent('booking:confirmed', { booking: updated });
      }
      await fetchTours();
      await fetchBookings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete swap/refund. Please retry.');
    } finally {
      setSwapBusyId(null);
    }
  };

  const bestBetTours = useMemo(() => {
    const scoreTour = (t: TourSummary) => {
      const openDep = t.departures.find((d) => d.status !== 'CANCELLED' && d.seatsRemaining > 0);
      if (!openDep) return -1;
      const healthBonus = openDep.status === 'SCHEDULED' ? 50 : 10;
      return healthBonus + openDep.seatsRemaining * 2 + (t.avgRating ?? 4);
    };
    return [...tours].sort((a, b) => scoreTour(b) - scoreTour(a));
  }, [tours]);

  const filterControls = (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {CATEGORY_TABS.map((cat) => (
          <button
            key={cat.key || 'all'}
            type="button"
            onClick={() => setCategory(cat.key)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-2xl text-xs font-semibold ch-ease ${
              category === cat.key
                ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-bold shadow-[var(--shadow-glow)]'
                : 'ch-glass text-[var(--text-primary)] hover:border-[var(--accent)]'
            }`}
          >
            <Icon name={cat.icon} className="w-3.5 h-3.5" />
            {cat.label}
          </button>
        ))}
      </div>

      <LanguagePicker value={language} onChange={setLanguage} />

      <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-[var(--text-primary)]">
        <label className="inline-flex items-center gap-2 min-h-[44px] cursor-pointer">
          <input
            type="checkbox"
            checked={sameDay}
            onChange={(e) => {
              setSameDay(e.target.checked);
              if (e.target.checked) setDateFilter('');
            }}
            className="w-4 h-4 accent-[var(--accent)] rounded"
          />
          Today only
        </label>
        <label className="inline-flex items-center gap-2 min-h-[44px] cursor-pointer">
          <input
            type="checkbox"
            checked={availableOnly}
            onChange={(e) => setAvailableOnly(e.target.checked)}
            className="w-4 h-4 accent-[var(--accent)] rounded"
          />
          Seats open
        </label>
      </div>
    </div>
  );

  return (
    <div className="space-y-8">
      {/* Copper Horizon Search & Discovery Banner */}
      <section className="relative overflow-hidden rounded-[2rem] ch-glass border border-[var(--border-strong)] text-[var(--text-primary)] p-6 sm:p-9 shadow-[var(--shadow-glass)] ch-vertical-grid">
        <div
          className="absolute -right-24 -top-24 w-80 h-80 rounded-full blur-3xl pointer-events-none"
          style={{ background: 'var(--ember-radial)' }}
        />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full ch-glass-strong border border-[var(--border-soft)] text-[11px] font-mono font-semibold uppercase tracking-widest text-[var(--accent-hover)]">
                <Icon name="shield" className="w-3.5 h-3.5 text-[var(--accent-hover)]" />
                Copper Horizon · Live Pickup · 1-Tap Weather Swap
              </span>
              {api.mode === 'mock' && <SimulationBadge mode="SIMULATION" label="SIMULATION · SEEDED DEMO" />}
            </div>
            <h2 className="font-display-italic text-2xl sm:text-4xl font-bold tracking-tight mt-3 leading-[1.12] text-[var(--text-primary)]">
              Sail Alleppey Backwaters &amp; Misty Ridges Without Guesswork
            </h2>
            <p className="text-sm sm:text-base text-[var(--text-secondary)] mt-2 max-w-xl">
              Real-time seat meters, offline boarding QR passes, live shuttle GPS tracking, and calm weather protection.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1.5 rounded-full bg-[var(--bg-raised)] border border-[var(--border-soft)] text-[var(--text-primary)]">
            <span className={`w-2 h-2 rounded-full ${cacheHit ? 'bg-[var(--go)]' : 'bg-[var(--accent)]'}`} />
            {api.mode === 'mock' ? 'Mock BFF Fixtures' : cacheHit ? 'Redis Cache HIT' : 'Connected to booking service'}
          </span>
        </div>

        {/* Destination & Multilingual Chips */}
        <div className="relative mt-5 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[var(--text-secondary)] font-semibold">Hubs:</span>
            {DESTINATIONS.map((dest) => (
              <button
                key={dest}
                type="button"
                onClick={() => setQuery(query === dest ? '' : dest)}
                className={`min-h-[44px] px-4 py-2 rounded-full font-bold border ch-ease ${
                  query.toLowerCase() === dest.toLowerCase()
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] shadow-[var(--shadow-glow)]'
                    : 'ch-glass text-[var(--text-primary)] border-[var(--border-soft)] hover:border-[var(--accent)]'
                }`}
              >
                {dest}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <span className="text-[var(--text-secondary)] font-semibold shrink-0">Explore in 4 scripts:</span>
            {MULTILINGUAL_QUICK_CHIPS.map((chip) => (
              <button
                key={chip.lang}
                type="button"
                onClick={() => {
                  setConciergePrompt(chip.text);
                  void handleConciergeSearch(chip.text, chip.lang);
                }}
                className="shrink-0 min-h-[44px] px-3.5 py-2 rounded-2xl ch-glass hover:border-[var(--accent)] text-[var(--text-primary)] text-xs font-semibold ch-ease"
              >
                {chip.text}
              </button>
            ))}
          </div>

          {/* F5 Read-Only AI Concierge Search Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleConciergeSearch(conciergePrompt);
            }}
            className="flex flex-col sm:flex-row gap-2 pt-1"
          >
            <input
              aria-label="Ask AI Concierge"
              data-testid="f5-concierge-input"
              type="text"
              value={conciergePrompt}
              onChange={(e) => setConciergePrompt(e.target.value)}
              placeholder="Ask AI Concierge (read-only): e.g. Boat tour tomorrow in Alleppey..."
              className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[var(--bg-raised)] border border-[var(--border-strong)] text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
            <Button type="submit" variant="primary" size="sm" loading={conciergeBusy}>
              <Icon name="sparkles" className="w-3.5 h-3.5" />
              Ask AI Concierge
            </Button>
          </form>

          {conciergeResult && (
            <div
              data-testid="f5-concierge-result"
              className="rounded-2xl ch-glass-strong border border-[var(--border-strong)] p-3.5 text-xs space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <SimulationBadge mode={conciergeResult.agentMode} modelName={conciergeResult.modelName ?? undefined} />
                  <StatusChip label="READ-ONLY · NEVER BOOKS" tone="sky" />
                </div>
                <button
                  type="button"
                  onClick={() => setConciergeResult(null)}
                  className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline text-[11px]"
                >
                  Dismiss
                </button>
              </div>
              <p className="font-semibold text-[var(--text-primary)]">{conciergeResult.reply}</p>
              <p className="text-[var(--text-secondary)]">{conciergeResult.explanation}</p>
              <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                {(conciergeResult.toolCalls ?? []).map((tc, i) => (
                  <span key={i} className="px-2 py-0.5 rounded bg-[var(--bg-raised)] text-[var(--accent-hover)] border border-[var(--border-soft)]">
                    {tc.tool}({JSON.stringify(tc.output)})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Search & Multi-Filter Card */}
        <div className="relative mt-4 ch-glass-strong text-[var(--text-primary)] rounded-2xl p-4 shadow-[var(--shadow-glass)] border border-[var(--border-soft)] space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
            <div className="md:col-span-5 relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]">
                <Icon name="pin" className="w-4 h-4" />
              </span>
              <input
                aria-label="Search destination or tour"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Alleppey, Munnar, Trivandrum..."
                className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-[var(--bg-raised)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
            </div>

            <div className="md:col-span-3">
              <input
                aria-label="Filter by date"
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[var(--bg-raised)] border border-[var(--border-soft)] text-xs font-semibold text-[var(--text-primary)]"
              />
            </div>

            <div className="md:col-span-4 flex gap-2">
              <select
                aria-label="Time of day"
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value as any)}
                className="flex-1 min-h-[44px] px-3 py-2.5 rounded-xl bg-[var(--bg-raised)] border border-[var(--border-soft)] text-xs font-semibold text-[var(--text-primary)]"
              >
                <option value="all">Any Time</option>
                <option value="morning">Morning (Before 12:00)</option>
                <option value="afternoon">Afternoon (12:00 – 17:00)</option>
                <option value="evening">Evening (After 17:00)</option>
              </select>
              <Button
                variant="outline"
                size="sm"
                className="md:hidden"
                aria-label="Filters and schedule drawer"
                onClick={() => setFilterSheetOpen(true)}
              >
                <Icon name="sliders" className="w-4 h-4" />
                Filters
              </Button>
            </div>
          </div>

          <div className="max-md:hidden pt-2 border-t border-[var(--border-soft)]">{filterControls}</div>
        </div>
      </section>

      {/* Today Near You · Best Bet Today Rail */}
      {!loading && bestBetTours.length > 0 && (
        <section className="space-y-3 min-w-0 max-w-full" aria-label="Best bet today rail">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-mono font-bold uppercase tracking-widest text-[var(--accent-hover)]">Best Bet Today</p>
              <h3 className="font-display-italic text-xl font-bold text-[var(--text-primary)]">Today Near You</h3>
            </div>
            <StatusChip label="Sorted by schedule & seats" tone="emerald" />
          </div>
          <div className="flex gap-3 overflow-x-auto max-w-full pb-2 snap-x">
            {bestBetTours.slice(0, 4).map((t) => {
              const firstDep = t.departures[0];
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => void openDetail(t.id)}
                  className="snap-start shrink-0 w-72 text-left rounded-2xl ch-glass hover:border-[var(--accent)] p-3.5 shadow-[var(--shadow-glass)] ch-ease"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--accent-hover)]">
                      {t.locationName}
                    </span>
                    <span className="text-xs font-extrabold text-[var(--text-primary)]">₹{t.priceInr}</span>
                  </div>
                  <p className="font-display text-sm font-bold text-[var(--text-primary)] mt-1 line-clamp-1">{t.title}</p>
                  {firstDep && (
                    <p className="text-[11px] text-[var(--text-muted)] mt-1">
                      Next {new Date(firstDep.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {firstDep.seatsRemaining} seats left
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {error && <ErrorState message={error} onRetry={() => void fetchTours()} />}

      {swapMsg && (
        <div className="rounded-2xl bg-[var(--go-surface)] border border-[var(--go-border)] px-4 py-3.5 text-sm font-semibold text-[var(--go)] flex items-center gap-2.5">
          <Icon name="check" className="w-4 h-4 shrink-0" />
          <span>{swapMsg}</span>
        </div>
      )}

      {waitlistMsg && (
        <div className="rounded-2xl bg-[var(--watch-surface)] border border-[var(--watch-border)] px-4 py-3 text-xs font-bold text-[var(--watch)] flex items-center justify-between gap-2">
          <span>{waitlistMsg}</span>
          <button type="button" onClick={() => setWaitlistMsg(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* F6 Waitlist Seat Offers */}
      {waitlistOffers.filter((o) => o.status === 'PENDING').length > 0 && (
        <section className="rounded-3xl border border-[var(--accent)] ch-glass p-5 shadow-[var(--shadow-glow)] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display-italic text-lg font-bold text-[var(--text-primary)]">Smart Waitlist Seat Offer Ready</h3>
            <StatusChip label="OFFER EXPIRING" tone="amber" pulse />
          </div>
          {waitlistOffers
            .filter((o) => o.status === 'PENDING')
            .map((offer) => (
              <div key={offer.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--bg-raised)] p-4 border border-[var(--border-soft)]">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {offer.seats} seat(s) opened on your waitlisted departure · Expires {new Date(offer.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </p>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => void handleWaitlistOffer(offer.id, true)}>
                    Accept Offer
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void handleWaitlistOffer(offer.id, false)}>
                    Decline
                  </Button>
                </div>
              </div>
            ))}
        </section>
      )}

      {/* Workflow 3: Weather Cancellation Notice + F2 Pre-filled Weather Guard + F3 Decision Receipt */}
      {bookings
        .filter((b) => (b.status === 'CANCELLED' || (b.status === 'CONFIRMED' && b.departureStatus === 'CANCELLED')))
        .map((cancelled) => {
          const alts = alternativesByBooking[cancelled.id] ?? [];
          const guardPref = guardByBooking[cancelled.id];
          const primaryAlt =
            alts.find((a) => a.departureId === guardPref?.preferredDepartureId) ?? alts[0];
          const otherAlts = alts.filter((a) => a.departureId !== primaryAlt?.departureId);
          return (
            <section
              key={cancelled.id}
              data-testid="cancellation-alert-card"
              className="rounded-3xl border-2 border-[var(--risk)] bg-[var(--risk-surface)] p-6 shadow-[var(--shadow-glass)] space-y-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusChip label="WEATHER CANCELLATION" tone="rose" pulse />
                    {api.mode === 'mock' && <SimulationBadge mode="SIMULATION" label="AI SAFETY AGENT · SIMULATION" />}
                    {guardPref && (
                      <StatusChip
                        label={`Weather Guard pre-selected: ${guardPref.fallback}`}
                        tone="amber"
                      />
                    )}
                  </div>
                  <h3 className="font-display text-xl font-bold text-[var(--text-primary)]">
                    Your {cancelled.tourTitle} departure was cancelled
                  </h3>
                  <p className="text-sm text-[var(--text-primary)] max-w-2xl">
                    Your departure was cancelled. Choose a replacement or confirm your refund below.
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => void openDecisionReceipt(cancelled.id)}>
                  View Decision Receipt
                </Button>
              </div>

              {primaryAlt ? (
                <div className="rounded-2xl ch-glass border-2 border-[var(--go-border)] p-5 flex flex-wrap items-center justify-between gap-4 shadow-[var(--shadow-glass)]">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusChip
                        label={
                          guardPref?.fallback === 'RESCHEDULE'
                            ? `Weather Guard Backup · ${primaryAlt.matchScore}% match`
                            : `Recommended (${primaryAlt.matchScore}% match)`
                        }
                        tone="emerald"
                      />
                      <span className="text-xs font-bold text-[var(--text-muted)]">
                        {primaryAlt.language.toUpperCase()} · {primaryAlt.seatsRemaining} seats left
                      </span>
                    </div>
                    <p className="font-display-italic text-base font-bold text-[var(--text-primary)]">{primaryAlt.tourTitle}</p>
                    <p className="text-xs text-[var(--text-muted)]">
                      Departs {new Date(primaryAlt.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {primaryAlt.reason}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    <Button
                      variant={guardPref?.fallback === 'REFUND' ? 'outline' : 'primary'}
                      loading={swapBusyId === cancelled.id}
                      onClick={() => void handleRebookOrRefund(cancelled.id, 'REBOOK', primaryAlt.departureId)}
                    >
                      Reschedule to {new Date(primaryAlt.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Button>
                    <Button
                      variant={guardPref?.fallback === 'REFUND' ? 'primary' : 'outline'}
                      loading={swapBusyId === cancelled.id}
                      onClick={() => void handleRebookOrRefund(cancelled.id, 'REFUND')}
                    >
                      Refund ₹{cancelled.totalInr}
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  variant="outline"
                  loading={swapBusyId === cancelled.id}
                  onClick={() => void handleRebookOrRefund(cancelled.id, 'REFUND')}
                >
                  Refund ₹{cancelled.totalInr}
                </Button>
              )}

              {otherAlts.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">Other compatible departures</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {otherAlts.map((alt) => (
                      <div key={alt.departureId} className="rounded-2xl ch-glass border border-[var(--border-soft)] p-3.5 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-bold text-[var(--text-primary)]">{alt.tourTitle}</p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {new Date(alt.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {alt.language.toUpperCase()} · {alt.seatsRemaining} seats
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={swapBusyId === cancelled.id}
                          onClick={() => void handleRebookOrRefund(cancelled.id, 'REBOOK', alt.departureId)}
                        >
                          Select
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          );
        })}

      {/* Prominent QR Ticket Card */}
      {activeBooking?.ticket && (
        <section className="rounded-3xl ch-glass border border-[var(--go-border)] p-6 sm:p-8 flex flex-col items-center shadow-[var(--shadow-glass)]">
          <div className="w-full max-w-md flex justify-between items-center mb-4">
            <div>
              <p className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--go)]">Booking Confirmed</p>
              <h3 className="font-display-italic text-lg font-extrabold text-[var(--text-primary)]">Your Offline-Cached QR Pass</h3>
            </div>
            <Button variant="outline" size="sm" onClick={() => setActiveBooking(null)}>
              Close
            </Button>
          </div>
          <BoardingPassTicket
            ticket={activeBooking.ticket}
            tourTitle={activeBooking.tourTitle}
            startsAt={activeBooking.startsAt}
            pickupPointName={activeBooking.pickupPointName}
            seats={activeBooking.seats}
            onTrackPickup={() => onOpenPickup?.(activeBooking.departureId)}
            onSharePickup={() => void handleSharePickup(activeBooking.id)}
          />
        </section>
      )}

      {/* Tours Grid */}
      {loading ? (
        <LoadingCard />
      ) : tours.length === 0 ? (
        <EmptyState
          title="No departures match those filters"
          subtitle="Clear filters or uncheck 'Today only' to explore all scheduled Kerala tours."
          action={
            <Button
              onClick={() => {
                setQuery('');
                setLanguage('');
                setCategory('');
                setSameDay(false);
                setDateFilter('');
                setTimeSlot('all');
                setAvailableOnly(false);
              }}
            >
              Reset all filters
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {tours.map((tour) => {
            const dep0 = tour.departures[0];
            const h = dep0 ? healthByDep[dep0.id] : undefined;
            return (
              <TourCard
                key={tour.id}
                tour={tour}
                healthScore={h?.score}
                healthVerdict={h?.level}
                onInspectReviews={(id) => void openDetail(id)}
                onOpenPickup={(depId) => {
                  emitAppEvent('departure:selected', { departureId: depId, tourId: tour.id });
                  onOpenPickup?.(depId);
                }}
                onBookDeparture={openCheckout}
                onJoinWaitlist={(t, d) => void handleJoinWaitlist(t, d)}
              />
            );
          })}
        </div>
      )}

      {/* My Bookings */}
      {bookings.length > 0 && (
        <section className="rounded-3xl ch-glass p-6 shadow-[var(--shadow-glass)] space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display-italic text-lg font-extrabold text-[var(--text-primary)]">Your Active Passes &amp; Bookings</h3>
            <span className="text-xs font-semibold text-[var(--text-muted)]">{bookings.length} total</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {bookings.map((b) => (
              <div
                key={b.id}
                className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-raised)] p-4 flex items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <p className="text-sm font-bold text-[var(--text-primary)]">{b.tourTitle}</p>
                  <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <span>{b.seats} seat(s) · ₹{b.totalInr}</span>
                    <StatusChip
                      label={b.status === 'CONFIRMED' && b.departureStatus === 'CANCELLED' ? 'Departure cancelled' : b.status}
                      tone={b.departureStatus === 'CANCELLED' || b.status === 'CANCELLED' ? 'rose' : b.status === 'CONFIRMED' ? 'emerald' : 'sky'}
                    />
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button variant="outline" size="sm" onClick={() => onOpenPickup?.(b.departureId)}>
                    Map
                  </Button>
                  {b.ticket && b.status === 'CONFIRMED' && b.departureStatus !== 'CANCELLED' && (
                    <Button size="sm" onClick={() => setActiveBooking(b)}>
                      QR Pass
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Checkout Modal */}
      <Modal
        open={Boolean(selectedDep && selectedTour)}
        title={selectedTour?.title ?? 'Checkout'}
        subtitle={
          selectedDep && selectedTour
            ? `${selectedTour.pickupPointName} · ${new Date(selectedDep.startsAt).toLocaleString()} · Guide: ${selectedDep.guideName}`
            : undefined
        }
        onClose={() => !bookingBusy && setSelectedDep(null)}
      >
        {selectedDep && selectedTour && (
          <div className="space-y-4">
            <StatusStepper
              activeKey={checkoutStep}
              steps={[
                { key: 'seats', label: 'Seats' },
                { key: 'details', label: 'Guest' },
                { key: 'guard', label: 'Weather Guard' },
                { key: 'pay', label: 'Confirm & QR' },
              ]}
            />
            <label className="block text-xs font-bold text-[var(--text-primary)]">
              Lead Traveller Name
              <input
                type="text"
                value={travellerName}
                onChange={(e) => {
                  setTravellerName(e.target.value);
                  setCheckoutStep('details');
                }}
                className="mt-1 w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-raised)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </label>

            <div className="flex items-center justify-between bg-[var(--bg-raised)] rounded-2xl p-4 border border-[var(--border-soft)]">
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)]">Seats</p>
                <p className="text-xs text-[var(--text-muted)]">{selectedDep.seatsRemaining} remaining</p>
              </div>
              <div className="flex items-center gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  aria-label="Decrease seats"
                  onClick={() => {
                    setSeats((s) => Math.max(1, s - 1));
                    setCheckoutStep('seats');
                  }}
                >
                  -
                </Button>
                <span className="text-base font-extrabold w-5 text-center">{seats}</span>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label="Increase seats"
                  onClick={() => {
                    setSeats((s) => Math.min(Math.min(8, selectedDep.seatsRemaining), s + 1));
                    setCheckoutStep('seats');
                  }}
                >
                  +
                </Button>
              </div>
            </div>

            {/* F11 Optional Arrival Voice Alerts & Consent (unchecked by default) */}
            <PhoneConsentField
              countryCode={countryCode}
              nationalPhone={nationalPhone}
              preferredLanguage={voiceLanguage}
              voiceConsent={voiceConsent}
              onChangeCountryCode={setCountryCode}
              onChangeNationalPhone={setNationalPhone}
              onChangeLanguage={setVoiceLanguage}
              onChangeConsent={setVoiceConsent}
            />

            {/* F2 Weather Guard Choice */}
            <div className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--accent-hover)]">
                  Weather Guard Backup (F2)
                </span>
                <StatusChip label="Always asks to confirm" tone="sky" />
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Pre-choose your backup if monsoon weather pauses this trip. Nothing moves without your confirm tap.
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(['RESCHEDULE', 'REFUND'] as const).map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    data-testid={`weather-guard-${choice.toLowerCase()}`}
                    onClick={() => {
                      setWeatherGuardChoice(choice);
                      setCheckoutStep('guard');
                    }}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border-2 text-left text-xs font-bold ch-ease ${
                      weatherGuardChoice === choice
                        ? 'border-[var(--accent)] bg-[rgba(232,116,59,0.16)] text-[var(--text-primary)]'
                        : 'border-[var(--border-soft)] bg-[var(--bg-glass)] text-[var(--text-muted)]'
                    }`}
                  >
                    {choice === 'RESCHEDULE' ? 'Auto-suggest swap' : 'Prefer full refund'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {(['MOCK_UPI', 'MOCK_CARD'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setPaymentMethod(m);
                    setCheckoutStep('pay');
                  }}
                  className={`min-h-[44px] p-3.5 rounded-2xl border-2 text-left ch-ease ${
                    paymentMethod === m
                      ? 'border-[var(--accent)] bg-[rgba(232,116,59,0.16)]'
                      : 'border-[var(--border-soft)] bg-[var(--bg-glass)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <p className="text-xs font-extrabold text-[var(--text-primary)]">
                    {m === 'MOCK_UPI' ? 'UPI Instant (Mock)' : 'Credit / Debit Card (Mock)'}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">Idempotency-Key protected</p>
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--text-muted)] min-h-[44px]">
              <input
                type="checkbox"
                checked={simulateDecline}
                onChange={(e) => setSimulateDecline(e.target.checked)}
              />
              Simulate payment failure (tests retry-safe compensation)
            </label>

            {bookingError && <ErrorState title="Payment failed" message={bookingError} onRetry={() => void handleBook()} />}

            <Button size="lg" className="w-full" loading={bookingBusy} onClick={() => void handleBook()}>
              {bookingBusy ? 'Confirming Seats...' : `Pay ₹${selectedTour.priceInr * seats} & Issue QR`}
            </Button>
          </div>
        )}
      </Modal>

      {/* Mobile Filter Bottom Sheet */}
      <BottomSheet
        open={filterSheetOpen}
        title="Filter Tours"
        subtitle="Narrow by category, script, or today's open seats"
        onClose={() => setFilterSheetOpen(false)}
      >
        {filterControls}
      </BottomSheet>

      {/* Tour Detail Modal */}
      <Modal
        open={Boolean(detailTour)}
        title={detailTour?.title ?? 'Tour Details'}
        subtitle={detailTour?.locationName}
        onClose={() => setDetailTour(null)}
      >
        {detailTour && (
          <div className="space-y-4">
            {detailTour.coverPhotoUrl && !detailImgBroken ? (
              <img
                src={detailTour.coverPhotoUrl}
                alt={detailTour.title}
                onError={() => setDetailImgBroken(true)}
                className="w-full h-44 object-cover rounded-2xl"
              />
            ) : (
              <div
                className="w-full h-36 rounded-2xl flex items-center justify-center text-[var(--accent-ink)]"
                style={{ background: 'var(--ember-gradient)' }}
              >
                <Icon
                  name={detailTour.category === 'BOAT' ? 'boat' : detailTour.category === 'HIKE' ? 'mountain' : 'walk'}
                  className="w-16 h-16"
                />
              </div>
            )}
            <WeatherSkyCard
              scenario={
                detailHealth?.level === 'AT_RISK'
                  ? 'ROUGH_SEA'
                  : detailHealth?.level === 'WATCH'
                    ? 'HIGH_WIND'
                    : detailTour.departures.some((d) => d.status === 'CANCELLED')
                      ? 'RAIN'
                      : 'CLEAR'
              }
              title={detailTour.pickupPointName}
              healthScore={detailHealth?.score}
              summary={
                detailHealth
                  ? `${detailHealth.level} (Risk ${detailHealth.score}/100 · ${detailHealth.source}): ${detailHealth.factors.map((f) => f.label).join(' · ')}`
                  : `Verified coastal departure monitor · ${detailTour.departures.filter((d) => d.status !== 'CANCELLED').length} open slot(s) today.`
              }
              outlook={detailHealth?.outlook48h?.map((slot) => ({
                timeLabel: new Date(slot.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                condition: slot.riskScore >= 70 ? 'Squall Risk' : slot.riskScore >= 40 ? 'Breezy' : 'Calm',
                rainMm: slot.rainMmPerHr ?? 0,
                score: slot.riskScore,
              }))}
            />
            <p className="text-sm text-[var(--text-primary)]">{detailTour.description}</p>
            <div className="rounded-2xl bg-[var(--bg-raised)] p-3.5 text-xs text-[var(--text-primary)] border border-[var(--border-soft)]">
              <strong>Verified Pickup Pin:</strong> {detailTour.pickupPointName} ({detailTour.pickupLat.toFixed(4)},{' '}
              {detailTour.pickupLng.toFixed(4)})
            </div>
            <div className="space-y-2.5">
              <h4 className="font-display-italic text-sm font-bold text-[var(--text-primary)]">Guest Reviews</h4>
              {(detailTour.reviews ?? []).length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No reviews yet.</p>
              ) : (
                detailTour.reviews?.map((r, i) => (
                  <div key={i} className="rounded-2xl border border-[var(--border-soft)] p-3.5 space-y-1">
                    <div className="flex justify-between text-xs font-bold">
                      <span>{r.authorDisplay}</span>
                      <span className="text-[var(--watch)]">★ {r.rating}/5</span>
                    </div>
                    <p className="text-xs text-[var(--text-muted)]">{r.comment}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* F3 Decision Receipt Modal */}
      <Modal
        open={Boolean(receiptModal)}
        title="Cryptographic Decision Receipt (F3)"
        subtitle="Hash-chained audit record (SHA-256)"
        onClose={() => setReceiptModal(null)}
      >
        {receiptModal && (
          <DecisionReceipt
            decisionId={receiptModal.decisionId ?? ''}
            agentMode={receiptModal.agentMode ?? 'SIMULATION'}
            action={receiptModal.decisionAction ?? 'RECOMMENDED'}
            hash={receiptModal.hash}
            prevHash={receiptModal.prevHash}
            chainVerified={receiptModal.chainValid}
            rationale={receiptModal.rationale ?? 'Decision recorded in immutable audit chain.'}
          />
        )}
      </Modal>

      {/* F9 Share Live Pickup Modal */}
      <Modal
        open={Boolean(shareModal)}
        title="Share Live Pickup Link (F9)"
        subtitle="Read-only · Expiring token · Zero PII shared"
        onClose={() => setShareModal(null)}
      >
        {shareModal && (
          <div data-testid="f9-share-modal" className="space-y-4">
            <div className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-3.5 text-xs space-y-1.5">
              <p className="font-bold text-[var(--text-primary)]">Anyone with this link sees only pickup jetty &amp; shuttle ETA:</p>
              <p className="font-mono break-all text-[var(--accent-hover)]">{shareModal.url}</p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Expires at {new Date(shareModal.expiresAt).toLocaleString()}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => {
                  void navigator.clipboard?.writeText(shareModal.url);
                }}
              >
                Copy Link
              </Button>
              {onOpenShare && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const tok = shareModal.shareToken;
                    setShareModal(null);
                    onOpenShare(tok);
                  }}
                >
                  Open Live Share View
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default TourSearchApp;
