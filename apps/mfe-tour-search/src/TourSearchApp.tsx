import React, { useCallback, useEffect, useState } from 'react';
import type {
  AlternativeDeparture,
  BookingResponse,
  DepartureSummary,
  TourSummary,
} from '@excursions/shared-types';
import { EmptyState, Icon, LoadingCard, QrTicketCard, StatusBadge } from '@excursions/ui-kit';

export interface TourSearchProps {
  bffUrl: string;
  token?: string | null;
  userRole?: string | null;
  refreshNonce?: number;
  onOpenPickup?: (departureId: string) => void;
  onRequireLogin?: () => void;
}

interface TourDetailPayload extends TourSummary {
  reviews?: Array<{ authorDisplay: string; rating: number; comment: string; createdAt: string }>;
}

const CATEGORY_TABS = [
  { key: '', label: 'All Tours', icon: 'compass' as const },
  { key: 'BOAT', label: 'Boat Trips', icon: 'boat' as const },
  { key: 'HIKE', label: 'Mountain Hikes', icon: 'mountain' as const },
  { key: 'CITY_WALK', label: 'City Walks', icon: 'walk' as const },
];

const LANG_CHIPS = [
  { key: '', label: 'Any Lang' },
  { key: 'en', label: 'EN' },
  { key: 'ml', label: 'ML' },
  { key: 'hi', label: 'HI' },
  { key: 'fr', label: 'FR' },
];

export const TourSearchApp: React.FC<TourSearchProps> = ({
  bffUrl,
  token,
  refreshNonce = 0,
  onOpenPickup,
  onRequireLogin,
}) => {
  const [tours, setTours] = useState<TourSummary[]>([]);
  const [cacheHit, setCacheHit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [sameDay, setSameDay] = useState(true);
  const [language, setLanguage] = useState('');
  const [category, setCategory] = useState('');

  const [detailTour, setDetailTour] = useState<TourDetailPayload | null>(null);
  const [selectedTour, setSelectedTour] = useState<TourSummary | null>(null);
  const [selectedDep, setSelectedDep] = useState<DepartureSummary | null>(null);
  const [seats, setSeats] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState<'MOCK_UPI' | 'MOCK_CARD'>('MOCK_UPI');
  const [simulateDecline, setSimulateDecline] = useState(false);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookings, setBookings] = useState<BookingResponse[]>([]);
  const [activeBooking, setActiveBooking] = useState<BookingResponse | null>(null);

  const [alternativesByBooking, setAlternativesByBooking] = useState<Record<string, AlternativeDeparture[]>>({});
  const [swapMsg, setSwapMsg] = useState<string | null>(null);

  const fetchTours = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (sameDay) qs.set('sameDay', 'true');
      if (language) qs.set('language', language);
      if (category) qs.set('category', category);
      if (query.trim()) qs.set('q', query.trim());
      const res = await fetch(`${bffUrl}/tours?${qs.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { tours: TourSummary[]; cacheHit: boolean };
      setTours(data.tours);
      setCacheHit(data.cacheHit);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load tours');
    } finally {
      setLoading(false);
    }
  }, [bffUrl, sameDay, language, category, query]);

  const fetchBookings = useCallback(async () => {
    if (!token) {
      setBookings([]);
      return;
    }
    try {
      const res = await fetch(`${bffUrl}/bookings`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const list = (await res.json()) as BookingResponse[];
        setBookings(list);
        for (const b of list) {
          if (b.status === 'CANCELLED') {
            const altRes = await fetch(`${bffUrl}/bookings/${b.id}/alternatives`, {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (altRes.ok) {
              const alts = (await altRes.json()) as AlternativeDeparture[];
              setAlternativesByBooking((prev) => ({ ...prev, [b.id]: alts }));
            }
          }
        }
      }
    } catch {
      // ignore
    }
  }, [bffUrl, token]);

  useEffect(() => {
    void fetchTours();
  }, [fetchTours, refreshNonce]);

  useEffect(() => {
    void fetchBookings();
  }, [fetchBookings, refreshNonce]);

  const openDetail = async (tourId: string) => {
    try {
      const res = await fetch(`${bffUrl}/tours/${tourId}`);
      if (res.ok) {
        setDetailTour((await res.json()) as TourDetailPayload);
      }
    } catch {
      // ignore
    }
  };

  const handleBook = async () => {
    if (!selectedDep) return;
    if (!token) {
      onRequireLogin?.();
      return;
    }
    setBookingBusy(true);
    setError(null);
    try {
      const res = await fetch(`${bffUrl}/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          departureId: selectedDep.id,
          seats,
          paymentMethod,
          simulatePaymentFailure: simulateDecline,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || `Booking failed (${res.status})`);
      setActiveBooking(body as BookingResponse);
      setSelectedDep(null);
      setSimulateDecline(false);
      await fetchTours();
      await fetchBookings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Booking error');
    } finally {
      setBookingBusy(false);
    }
  };

  const handleRebookOrRefund = async (
    bookingId: string,
    choice: 'REBOOK' | 'REFUND',
    targetDepartureId?: string,
  ) => {
    if (!token) return;
    setSwapMsg(null);
    const res = await fetch(`${bffUrl}/bookings/${bookingId}/rebook-or-refund`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify({ choice, targetDepartureId }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.message || 'Action failed');
      return;
    }
    setSwapMsg(
      choice === 'REBOOK'
        ? 'Rescheduled in one tap! Your updated HMAC QR pass is ready below.'
        : 'Full refund issued immediately.',
    );
    if (choice === 'REBOOK') setActiveBooking(data as BookingResponse);
    await fetchTours();
    await fetchBookings();
  };

  return (
    <div className="space-y-8">
      {/* Editorial Hero + Floating Search Pill */}
      <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#072A27] via-[#0B3B36] to-[#0D746B] text-white p-6 sm:p-9 shadow-2xl shadow-emerald-950/15">
        <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-amber-400/15 blur-3xl pointer-events-none" />
        <div className="absolute -left-20 -bottom-24 w-64 h-64 rounded-full bg-teal-300/15 blur-3xl pointer-events-none" />

        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold uppercase tracking-widest text-emerald-200">
              <Icon name="shield" className="w-3.5 h-3.5 text-amber-300" />
              Verified Kerala Guides · Live Pickup · Weather Protected
            </div>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-3 leading-[1.12]">
              Discover Kerala’s Backwaters, Tea Ridges &amp; Heritage Walks
            </h2>
            <p className="text-sm sm:text-base text-emerald-100/90 mt-2.5 max-w-xl">
              Lock real-time seats atomically, follow your shuttle live to the jetty, and swap in one tap if monsoon weather hits.
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1.5 rounded-full bg-black/25 border border-white/10 text-emerald-100">
              <span className={`w-2 h-2 rounded-full ${cacheHit ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              {cacheHit ? 'Redis Cache HIT' : 'Postgres Live Read'}
            </span>
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div className="relative mt-6 bg-white/95 backdrop-blur-md text-slate-900 rounded-2xl p-3 shadow-xl border border-white/40 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
            <div className="md:col-span-6 relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                <Icon name="pin" className="w-4 h-4" />
              </span>
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Where to? Try Alleppey, Munnar, Fort..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-stone-100/80 border border-slate-200/80 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="md:col-span-4 flex flex-wrap gap-1.5">
              {LANG_CHIPS.map((l) => (
                <button
                  key={l.key || 'all'}
                  type="button"
                  onClick={() => setLanguage(l.key)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition ${
                    language === l.key
                      ? 'bg-emerald-800 text-white shadow-sm'
                      : 'bg-stone-100 text-slate-600 hover:bg-stone-200'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>

            <div className="md:col-span-2 flex items-center justify-between md:justify-end gap-2 px-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={sameDay}
                  onChange={(e) => setSameDay(e.target.checked)}
                  className="w-4 h-4 accent-emerald-700 rounded"
                />
                Today only
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap gap-1.5">
              {CATEGORY_TABS.map((cat) => (
                <button
                  key={cat.key || 'all'}
                  type="button"
                  onClick={() => setCategory(cat.key)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                    category === cat.key
                      ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                      : 'text-slate-600 hover:bg-stone-100 border border-transparent'
                  }`}
                >
                  <Icon name={cat.icon} className="w-3.5 h-3.5" />
                  {cat.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void fetchTours()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-950 px-2.5 py-1 rounded-lg hover:bg-emerald-50 transition"
            >
              <Icon name="refresh" className="w-3.5 h-3.5" />
              Refresh seats
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3.5 text-sm text-rose-900 flex items-center gap-2.5 shadow-sm">
          <Icon name="alert" className="w-4 h-4 text-rose-600 shrink-0" />
          <span className="font-medium">{error}</span>
        </div>
      )}

      {swapMsg && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3.5 text-sm font-semibold text-emerald-900 flex items-center gap-2.5 shadow-sm">
          <Icon name="check" className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{swapMsg}</span>
        </div>
      )}

      {/* Friendly Weather Cancellation & 1-Tap Reschedule */}
      {bookings
        .filter((b) => b.status === 'CANCELLED')
        .map((cancelled) => {
          const alts = alternativesByBooking[cancelled.id] ?? [];
          return (
            <section
              key={cancelled.id}
              data-testid="cancellation-alert-card"
              className="rounded-3xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 via-white to-orange-50 p-6 shadow-lg space-y-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <StatusBadge label="WEATHER PROTECTION ACTIVATED" tone="rose" pulse />
                  <h3 className="text-xl font-extrabold text-slate-900">
                    {cancelled.tourTitle} was paused for safety
                  </h3>
                  <p className="text-sm text-slate-600 max-w-2xl">
                    Severe weather breached our safety threshold. Choose a matched replacement departure below in one tap, or take an instant 100% refund of ₹{cancelled.totalInr}. We never auto-move you without your choice.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRebookOrRefund(cancelled.id, 'REFUND')}
                  className="px-4 py-2.5 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 shadow-sm transition"
                >
                  Instant Full Refund (₹{cancelled.totalInr})
                </button>
              </div>

              {alts.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {alts.slice(0, 2).map((alt) => (
                    <div
                      key={alt.departureId}
                      className="rounded-2xl bg-white border border-amber-200/90 p-4 shadow-sm flex items-center justify-between gap-4 hover:border-emerald-400 transition"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-extrabold">
                            {alt.matchScore}% Match
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500">
                            {alt.language.toUpperCase()} · {alt.seatsRemaining} seats open
                          </span>
                        </div>
                        <p className="text-sm font-bold text-slate-900">{alt.tourTitle}</p>
                        <p className="text-xs text-slate-600">
                          Today at {new Date(alt.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {alt.reason}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRebookOrRefund(cancelled.id, 'REBOOK', alt.departureId)}
                        className="shrink-0 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-sm transition"
                      >
                        1-Tap Rebook
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}

      {/* Prominent QR Ticket Overlay Card */}
      {activeBooking?.ticket && (
        <section className="rounded-3xl bg-gradient-to-b from-emerald-50/90 to-stone-50 border border-emerald-200 p-6 sm:p-8 flex flex-col items-center shadow-inner">
          <div className="w-full max-w-md flex justify-between items-center mb-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">Booking Confirmed</p>
              <h3 className="text-lg font-extrabold text-slate-900">Ready to Board</h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveBooking(null)}
              className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Dismiss
            </button>
          </div>
          <QrTicketCard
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
          subtitle="Clear your language filter or uncheck 'Today only' to explore all scheduled Kerala tours."
          action={
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setLanguage('');
                setCategory('');
                setSameDay(false);
              }}
              className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold"
            >
              Reset all filters
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {tours.map((tour) => (
            <article
              key={tour.id}
              data-testid={`tour-card-${tour.slug}`}
              className="group rounded-3xl bg-white border border-slate-200/90 shadow-sm hover:shadow-xl hover:-translate-y-0.5 transition-all duration-200 overflow-hidden flex flex-col"
            >
              <div className="relative h-52 bg-slate-200 overflow-hidden">
                {tour.coverPhotoUrl && (
                  <img
                    src={tour.coverPhotoUrl}
                    alt={tour.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
                <div className="absolute top-3.5 left-3.5 flex gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-white/95 backdrop-blur text-[11px] font-bold text-slate-900 shadow-sm">
                    {tour.category.replace('_', ' ')}
                  </span>
                </div>
                <div className="absolute top-3.5 right-3.5">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900/80 backdrop-blur text-[11px] font-bold text-amber-300">
                    <Icon name="star" className="w-3 h-3" />
                    {tour.avgRating}
                  </span>
                </div>
                <div className="absolute bottom-3.5 left-4 right-4 text-white">
                  <p className="text-[11px] font-semibold text-emerald-200 flex items-center gap-1">
                    <Icon name="pin" className="w-3 h-3" />
                    {tour.locationName}
                  </p>
                  <h3 className="text-lg font-extrabold leading-snug mt-0.5 line-clamp-2">{tour.title}</h3>
                </div>
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                <div className="space-y-2.5">
                  <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{tour.description}</p>
                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
                      <Icon name="clock" className="w-3.5 h-3.5 text-emerald-700" />
                      {tour.durationMins} mins · {tour.pickupPointName}
                    </span>
                    <button
                      type="button"
                      onClick={() => void openDetail(tour.id)}
                      className="text-emerald-700 font-bold hover:underline shrink-0"
                    >
                      Reviews
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5 border-t border-slate-100 pt-4">
                  <div className="flex items-baseline justify-between">
                    <div>
                      <span className="text-2xl font-black text-slate-900">₹{tour.priceInr}</span>
                      <span className="text-xs text-slate-500 ml-1">/ guest</span>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                      {tour.departures.length} slot(s)
                    </span>
                  </div>

                  <div className="space-y-2">
                    {tour.departures.map((dep) => {
                      const urgent = dep.seatsRemaining > 0 && dep.seatsRemaining <= 3 && dep.status !== 'CANCELLED';
                      return (
                        <div
                          key={dep.id}
                          className="rounded-2xl bg-stone-50/90 border border-slate-200/80 p-3 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-900">
                                {new Date(dep.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-700">
                                {dep.language.toUpperCase()}
                              </span>
                              {urgent && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                                  Only {dep.seatsRemaining} left
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">
                              {dep.status === 'CANCELLED' ? (
                                <span className="text-rose-700 font-bold">CANCELLED (Weather)</span>
                              ) : (
                                <>Guide: {dep.guideName} · {dep.seatsRemaining}/{dep.capacity} seats</>
                              )}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onOpenPickup?.(dep.id)}
                              title="Live Pickup Map"
                              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 transition"
                            >
                              <Icon name="bus" className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={dep.status === 'CANCELLED' || dep.seatsRemaining <= 0}
                              onClick={() => {
                                setSelectedTour(tour);
                                setSelectedDep(dep);
                                setSeats(1);
                              }}
                              className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white font-bold transition shadow-sm"
                            >
                              {dep.status === 'CANCELLED' ? 'Paused' : dep.seatsRemaining <= 0 ? 'Full' : 'Book'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* My Bookings Strip */}
      {bookings.length > 0 && (
        <section className="rounded-3xl bg-white border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-extrabold text-slate-900">Your Active Passes &amp; Bookings</h3>
            <span className="text-xs font-semibold text-slate-500">{bookings.length} total</span>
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
                    <StatusBadge
                      label={b.status}
                      tone={b.status === 'CONFIRMED' ? 'emerald' : b.status === 'CANCELLED' ? 'rose' : 'sky'}
                    />
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenPickup?.(b.departureId)}
                    className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                  >
                    Map
                  </button>
                  {b.ticket && b.status === 'CONFIRMED' && (
                    <button
                      type="button"
                      onClick={() => setActiveBooking(b)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-sm"
                    >
                      QR Pass
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Checkout Modal */}
      {selectedDep && selectedTour && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <StatusBadge label="Redis Lua Atomic Seat Lock" tone="emerald" />
                <h3 className="text-xl font-extrabold text-slate-900 mt-2">{selectedTour.title}</h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {selectedTour.pickupPointName} · {new Date(selectedDep.startsAt).toLocaleString()} · Guide: {selectedDep.guideName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDep(null)}
                className="px-3 py-1 rounded-xl bg-slate-100 text-xs font-bold text-slate-600 hover:bg-slate-200"
              >
                Close
              </button>
            </div>

            <div className="flex items-center justify-between bg-stone-50 rounded-2xl p-4 border border-slate-200">
              <div>
                <p className="text-sm font-bold text-slate-900">Number of Guests</p>
                <p className="text-xs text-slate-500">{selectedDep.seatsRemaining} seat(s) remaining</p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSeats((s) => Math.max(1, s - 1))}
                  className="w-9 h-9 rounded-xl border border-slate-300 bg-white font-bold text-lg"
                >
                  -
                </button>
                <span className="text-base font-extrabold w-5 text-center">{seats}</span>
                <button
                  type="button"
                  onClick={() => setSeats((s) => Math.min(Math.min(8, selectedDep.seatsRemaining), s + 1))}
                  className="w-9 h-9 rounded-xl border border-slate-300 bg-white font-bold text-lg"
                >
                  +
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {(['MOCK_UPI', 'MOCK_CARD'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPaymentMethod(m)}
                  className={`p-3.5 rounded-2xl border-2 text-left transition ${
                    paymentMethod === m
                      ? 'border-emerald-700 bg-emerald-50/70'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <p className="text-xs font-extrabold text-slate-900">
                    {m === 'MOCK_UPI' ? 'UPI Instant (Mock)' : 'Credit / Debit Card (Mock)'}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">Idempotent payment</p>
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-500">
              <input
                type="checkbox"
                checked={simulateDecline}
                onChange={(e) => setSimulateDecline(e.target.checked)}
              />
              Simulate payment decline (verifies Redis seat rollback compensation)
            </label>

            <button
              type="button"
              disabled={bookingBusy}
              onClick={() => void handleBook()}
              className="w-full py-3.5 px-5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-extrabold text-sm shadow-lg shadow-emerald-900/20 transition"
            >
              {bookingBusy ? 'Confirming Seats & Signing QR...' : `Pay ₹${selectedTour.priceInr * seats} & Get QR Pass`}
            </button>
          </div>
        </div>
      )}

      {/* Tour Reviews & Detail Modal */}
      {detailTour && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-start gap-3">
              <div>
                <p className="text-xs font-bold uppercase text-emerald-700">{detailTour.locationName}</p>
                <h3 className="text-xl font-extrabold text-slate-900">{detailTour.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailTour(null)}
                className="px-3 py-1 rounded-xl bg-slate-100 text-xs font-bold"
              >
                Close
              </button>
            </div>
            <p className="text-sm text-slate-600">{detailTour.description}</p>
            <div className="rounded-2xl bg-stone-50 p-3.5 text-xs text-slate-700 border border-slate-200">
              <strong>Verified Pickup Pin:</strong> {detailTour.pickupPointName} ({detailTour.pickupLat.toFixed(4)}, {detailTour.pickupLng.toFixed(4)})
            </div>
            <div className="space-y-2.5">
              <h4 className="text-sm font-bold text-slate-900">Guest Reviews (MongoDB)</h4>
              {(detailTour.reviews ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">No reviews yet.</p>
              ) : (
                detailTour.reviews?.map((r, i) => (
                  <div key={i} className="rounded-2xl border border-slate-200 p-3.5 space-y-1">
                    <div className="flex justify-between text-xs font-bold">
                      <span>{r.authorDisplay}</span>
                      <span className="text-amber-600">★ {r.rating}/5</span>
                    </div>
                    <p className="text-xs text-slate-600">{r.comment}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TourSearchApp;
