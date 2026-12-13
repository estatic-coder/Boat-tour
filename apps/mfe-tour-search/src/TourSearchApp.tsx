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
  EmptyState,
  ErrorState,
  Icon,
  LanguagePicker,
  LoadingCard,
  Modal,
  SimulationBadge,
  StatusChip,
  StatusStepper,
  TourCard,
  WeatherSkyCard,
  createApiClient,
  emitAppEvent,
} from '@excursions/ui-kit';

export interface TourSearchProps {
  bffUrl: string;
  token?: string | null;
  user?: { id: string; email: string; fullName: string; role: Role } | null;
  userRole?: string | null;
  refreshNonce?: number;
  onOpenPickup?: (departureId: string) => void;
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
  onRequireLogin,
}) => {
  const api = useMemo(() => createApiClient(bffUrl, token), [bffUrl, token]);

  const [tours, setTours] = useState<TourSummary[]>([]);
  const [cacheHit, setCacheHit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Full search filters
  const [query, setQuery] = useState('');
  const [sameDay, setSameDay] = useState(true);
  const [dateFilter, setDateFilter] = useState('');
  const [timeSlot, setTimeSlot] = useState<'all' | 'morning' | 'afternoon' | 'evening'>('all');
  const [language, setLanguage] = useState<LanguageCode | ''>('');
  const [category, setCategory] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState<'seats' | 'details' | 'pay'>('seats');

  const [detailTour, setDetailTour] = useState<TourDetailPayload | null>(null);
  const [detailImgBroken, setDetailImgBroken] = useState(false);
  const [selectedTour, setSelectedTour] = useState<TourSummary | null>(null);
  const [selectedDep, setSelectedDep] = useState<DepartureSummary | null>(null);
  const [travellerName, setTravellerName] = useState(user?.fullName ?? 'Ananya Nair');
  const [seats, setSeats] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState<'MOCK_UPI' | 'MOCK_CARD'>('MOCK_UPI');
  const [simulateDecline, setSimulateDecline] = useState(false);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const pendingIdempotencyRef = useRef<string>(crypto.randomUUID());

  const [bookings, setBookings] = useState<BookingResponse[]>([]);
  const [activeBooking, setActiveBooking] = useState<BookingResponse | null>(null);
  const [alternativesByBooking, setAlternativesByBooking] = useState<Record<string, AlternativeDeparture[]>>({});
  const [swapBusyId, setSwapBusyId] = useState<string | null>(null);
  const [swapMsg, setSwapMsg] = useState<string | null>(null);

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
      const list = await api.listBookings(user ?? undefined);
      setBookings(list);
      localStorage.setItem('ke_offline_bookings', JSON.stringify(list));
      navigator.serviceWorker?.controller?.postMessage({ type: 'CACHE_TICKETS', payload: list });

      for (const b of list) {
        if (b.status === 'CANCELLED') {
          const alts = await api.findAlternatives(b.id).catch(() => []);
          setAlternativesByBooking((prev) => ({ ...prev, [b.id]: alts }));
        }
      }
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

  const openDetail = async (tourId: string) => {
    try {
      setDetailImgBroken(false);
      const detail = await api.getTourDetail(tourId);
      setDetailTour(detail);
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
    setCheckoutStep('seats');
    emitAppEvent('departure:selected', { departureId: dep.id, tourId: tour.id });
  };

  const handleBook = async () => {
    if (!selectedDep || bookingBusy) return;
    if (!token) {
      onRequireLogin?.();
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
        },
        pendingIdempotencyRef.current,
        user ?? undefined,
      );
      setActiveBooking(created);
      setSelectedDep(null);
      setSimulateDecline(false);
      emitAppEvent('booking:confirmed', { booking: created });
      emitAppEvent('notification:received', {
        id: crypto.randomUUID(),
        title: 'Boarding Pass Ready',
        body: `${created.tourTitle ?? 'Tour'} (${created.seats} seat) confirmed.`,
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
          ? 'Rescheduled in one tap! Your replacement HMAC QR pass is ready.'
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
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-2xl text-xs font-semibold ke-ease ${
              category === cat.key
                ? 'bg-[var(--primary)] text-[var(--primary-ink)] shadow-sm'
                : 'bg-[var(--bg-surface-warm)] text-[var(--text-primary)] hover:opacity-85 border border-[var(--border-soft)]'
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
            className="w-4 h-4 accent-[#0B4F5C] rounded"
          />
          Today only
        </label>
        <label className="inline-flex items-center gap-2 min-h-[44px] cursor-pointer">
          <input
            type="checkbox"
            checked={availableOnly}
            onChange={(e) => setAvailableOnly(e.target.checked)}
            className="w-4 h-4 accent-[#0B4F5C] rounded"
          />
          Seats open
        </label>
      </div>
    </div>
  );

  return (
    <div className="space-y-8">
      {/* Monsoon & Backwater Hero + Multilingual Quick Picks */}
      <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#0B4F5C] via-[#0F6D72] to-[#1B8A8F] text-white p-6 sm:p-9 shadow-[var(--shadow-elevated)]">
        <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-[#F2A93B]/20 blur-3xl pointer-events-none" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[11px] font-semibold uppercase tracking-widest text-[#FBF7F0]">
                <Icon name="shield" className="w-3.5 h-3.5 text-[#F2A93B]" />
                Monsoon &amp; Backwater · Live Pickup · 1-Tap Weather Swap
              </span>
              {api.mode === 'mock' && <SimulationBadge mode="SIMULATION" label="SIMULATION · SEEDED DEMO" />}
            </div>
            <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight mt-3 leading-[1.12] text-white">
              Sail Alleppey Backwaters &amp; Misty Ridges Without Guesswork
            </h2>
            <p className="text-sm sm:text-base text-[#F1E8D8] mt-2 max-w-xl">
              Real-time seat meters, offline boarding QR passes, live shuttle GPS tracking, and calm weather protection.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1.5 rounded-full bg-[#12202B]/40 border border-white/15 text-[#FBF7F0]">
            <span className={`w-2 h-2 rounded-full ${cacheHit ? 'bg-[#5FD18C]' : 'bg-[#F2A93B]'}`} />
            {api.mode === 'mock' ? 'Mock BFF Fixtures' : cacheHit ? 'Redis Cache HIT' : 'Postgres Live'}
          </span>
        </div>

        {/* Destination & Multilingual Chips */}
        <div className="relative mt-5 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[#F1E8D8] font-semibold">Hubs:</span>
            {DESTINATIONS.map((dest) => (
              <button
                key={dest}
                type="button"
                onClick={() => setQuery(query === dest ? '' : dest)}
                className={`min-h-[44px] px-4 py-2 rounded-full font-bold border ke-ease ${
                  query.toLowerCase() === dest.toLowerCase()
                    ? 'bg-[#F2A93B] text-[#12202B] border-[#F2A93B]'
                    : 'bg-white/10 text-white border-white/25 hover:bg-white/20'
                }`}
              >
                {dest}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <span className="text-[#F1E8D8] font-semibold shrink-0">Explore in 4 scripts:</span>
            {MULTILINGUAL_QUICK_CHIPS.map((chip) => (
              <button
                key={chip.lang}
                type="button"
                onClick={() => {
                  setQuery(chip.query);
                  setLanguage(chip.lang);
                }}
                className="shrink-0 min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#12202B]/35 hover:bg-[#12202B]/55 text-[#FBF7F0] border border-white/20 text-xs font-semibold ke-ease"
              >
                {chip.text}
              </button>
            ))}
          </div>
        </div>

        {/* Search & Multi-Filter Card */}
        <div className="relative mt-4 bg-[var(--bg-surface-card)] text-[var(--text-primary)] rounded-2xl p-4 shadow-[var(--shadow-elevated)] border border-[var(--border-soft)] space-y-3">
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
                className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-[var(--bg-surface-subtle)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              />
            </div>

            <div className="md:col-span-3">
              <input
                aria-label="Filter by date"
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[var(--bg-surface-subtle)] border border-[var(--border-soft)] text-xs font-semibold text-[var(--text-primary)]"
              />
            </div>

            <div className="md:col-span-4 flex gap-2">
              <select
                aria-label="Time of day"
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value as any)}
                className="flex-1 min-h-[44px] px-3 py-2.5 rounded-xl bg-[var(--bg-surface-subtle)] border border-[var(--border-soft)] text-xs font-semibold text-[var(--text-primary)]"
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
                aria-label="Open filter bottom sheet"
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
              <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--lagoon-text)]">Best Bet Today</p>
              <h3 className="font-display text-xl font-bold text-[var(--text-primary)]">Today Near You</h3>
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
                  className="snap-start shrink-0 w-72 text-left rounded-2xl bg-[var(--bg-surface-card)] border border-[var(--border-soft)] p-3.5 shadow-sm hover:shadow-md ke-ease"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--lagoon-text)]">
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
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3.5 text-sm font-semibold text-emerald-950 flex items-center gap-2.5 shadow-sm">
          <Icon name="check" className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{swapMsg}</span>
        </div>
      )}

      {/* Workflow 3: Weather Cancellation Notice + Explicit One-Tap Reschedule / Refund */}
      {bookings
        .filter((b) => b.status === 'CANCELLED')
        .map((cancelled) => {
          const alts = alternativesByBooking[cancelled.id] ?? [];
          const primaryAlt = alts[0];
          const otherAlts = alts.slice(1);
          return (
            <section
              key={cancelled.id}
              data-testid="cancellation-alert-card"
              className="rounded-3xl border-2 border-[var(--danger-graphic)] bg-[var(--danger-surface)] p-6 shadow-[var(--shadow-soft)] space-y-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusChip label="WEATHER CANCELLATION" tone="rose" pulse />
                    <SimulationBadge mode="SIMULATION" label="AI SAFETY AGENT · SIMULATION" />
                  </div>
                  <h3 className="font-display text-xl font-bold text-[var(--text-primary)]">
                    Your {cancelled.tourTitle} departure is paused for safety
                  </h3>
                  <p className="text-sm text-[var(--text-primary)] max-w-2xl">
                    Reason: Monsoon rain &amp; winds breached verified safety thresholds for this route. We never move your booking automatically—tap to switch to a covered departure or refund in full:
                  </p>
                </div>
              </div>

              {primaryAlt ? (
                <div className="rounded-2xl bg-[var(--bg-surface-card)] border-2 border-[var(--go)]/40 p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <StatusChip label={`Recommended (${primaryAlt.matchScore}% match)`} tone="emerald" />
                      <span className="text-xs font-bold text-[var(--text-muted)]">
                        {primaryAlt.language.toUpperCase()} · {primaryAlt.seatsRemaining} seats left
                      </span>
                    </div>
                    <p className="font-display text-base font-bold text-[var(--text-primary)]">{primaryAlt.tourTitle}</p>
                    <p className="text-xs text-[var(--text-muted)]">
                      Departs {new Date(primaryAlt.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {primaryAlt.reason}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    <Button
                      loading={swapBusyId === cancelled.id}
                      onClick={() => void handleRebookOrRefund(cancelled.id, 'REBOOK', primaryAlt.departureId)}
                    >
                      Reschedule to {new Date(primaryAlt.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Button>
                    <Button
                      variant="outline"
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
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-600">Other compatible departures</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {otherAlts.map((alt) => (
                      <div key={alt.departureId} className="rounded-2xl bg-white border border-slate-200 p-3.5 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-bold text-slate-900">{alt.tourTitle}</p>
                          <p className="text-[11px] text-slate-600">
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
        <section className="rounded-3xl bg-gradient-to-b from-emerald-50/90 to-stone-50 border border-emerald-200 p-6 sm:p-8 flex flex-col items-center shadow-inner">
          <div className="w-full max-w-md flex justify-between items-center mb-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">Booking Confirmed</p>
              <h3 className="text-lg font-extrabold text-slate-900">Your Offline-Cached QR Pass</h3>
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
          {tours.map((tour) => (
            <TourCard
              key={tour.id}
              tour={tour}
              onInspectReviews={(id) => void openDetail(id)}
              onOpenPickup={(depId) => {
                emitAppEvent('departure:selected', { departureId: depId, tourId: tour.id });
                onOpenPickup?.(depId);
              }}
              onBookDeparture={openCheckout}
            />
          ))}
        </div>
      )}

      {/* My Bookings */}
      {bookings.length > 0 && (
        <section className="rounded-3xl bg-white border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-extrabold text-slate-900">Your Active Passes &amp; Bookings</h3>
            <span className="text-xs font-semibold text-slate-600">{bookings.length} total</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {bookings.map((b) => (
              <div
                key={b.id}
                className="rounded-2xl border border-slate-200 bg-stone-50/70 p-4 flex items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-900">{b.tourTitle}</p>
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <span>{b.seats} seat(s) · ₹{b.totalInr}</span>
                    <StatusChip
                      label={b.status}
                      tone={b.status === 'CONFIRMED' ? 'emerald' : b.status === 'CANCELLED' ? 'rose' : 'sky'}
                    />
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button variant="outline" size="sm" onClick={() => onOpenPickup?.(b.departureId)}>
                    Map
                  </Button>
                  {b.ticket && b.status === 'CONFIRMED' && (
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
                className="mt-1 w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </label>

            <div className="flex items-center justify-between bg-[var(--bg-surface-subtle)] rounded-2xl p-4 border border-[var(--border-soft)]">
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

            <div className="grid grid-cols-2 gap-3">
              {(['MOCK_UPI', 'MOCK_CARD'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setPaymentMethod(m);
                    setCheckoutStep('pay');
                  }}
                  className={`min-h-[44px] p-3.5 rounded-2xl border-2 text-left ke-ease ${
                    paymentMethod === m
                      ? 'border-[var(--primary)] bg-[var(--go-surface)]'
                      : 'border-[var(--border-soft)] bg-[var(--bg-surface-card)] hover:border-[var(--border-strong)]'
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
              <div className="w-full h-36 rounded-2xl bg-gradient-to-br from-[#0B4F5C] via-[#0F6D72] to-[#1B8A8F] flex items-center justify-center text-white/30">
                <Icon
                  name={detailTour.category === 'BOAT' ? 'boat' : detailTour.category === 'HIKE' ? 'mountain' : 'walk'}
                  className="w-16 h-16"
                />
              </div>
            )}
            <WeatherSkyCard
              scenario={detailTour.departures.some((d) => d.status === 'CANCELLED') ? 'RAIN' : 'CLEAR'}
              title={detailTour.pickupPointName}
              summary={`Verified coastal departure monitor · ${detailTour.departures.filter((d) => d.status !== 'CANCELLED').length} open slot(s) today. Detailed 48h Health outlook syncs with contracts-v2.`}
            />
            <p className="text-sm text-[var(--text-primary)]">{detailTour.description}</p>
            <div className="rounded-2xl bg-[var(--bg-surface-subtle)] p-3.5 text-xs text-[var(--text-primary)] border border-[var(--border-soft)]">
              <strong>Verified Pickup Pin:</strong> {detailTour.pickupPointName} ({detailTour.pickupLat.toFixed(4)},{' '}
              {detailTour.pickupLng.toFixed(4)})
            </div>
            <div className="space-y-2.5">
              <h4 className="font-display text-sm font-bold text-[var(--text-primary)]">Guest Reviews</h4>
              {(detailTour.reviews ?? []).length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No reviews yet.</p>
              ) : (
                detailTour.reviews?.map((r, i) => (
                  <div key={i} className="rounded-2xl border border-[var(--border-soft)] p-3.5 space-y-1">
                    <div className="flex justify-between text-xs font-bold">
                      <span>{r.authorDisplay}</span>
                      <span className="text-[var(--watch-text)]">★ {r.rating}/5</span>
                    </div>
                    <p className="text-xs text-[var(--text-muted)]">{r.comment}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default TourSearchApp;
