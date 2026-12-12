import React, { useCallback, useEffect, useState } from 'react';
import type {
  AlternativeDeparture,
  BookingResponse,
  DepartureSummary,
  TourSummary,
} from '@excursions/shared-types';
import { EmptyState, LoadingCard, QrTicketCard, StatusBadge } from '@excursions/ui-kit';

export interface TourSearchProps {
  bffUrl: string;
  token?: string | null;
  userRole?: string | null;
  refreshNonce?: number;
  onOpenPickup?: (departureId: string) => void;
  onRequireLogin?: () => void;
}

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

  const [selectedTour, setSelectedTour] = useState<TourSummary | null>(null);
  const [selectedDep, setSelectedDep] = useState<DepartureSummary | null>(null);
  const [seats, setSeats] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState<'MOCK_UPI' | 'MOCK_CARD'>('MOCK_UPI');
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
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || `Booking failed (${res.status})`);
      setActiveBooking(body as BookingResponse);
      setSelectedDep(null);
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
        ? 'Rescheduled in one tap! Your new HMAC QR pass is ready below.'
        : 'Full refund issued immediately.',
    );
    if (choice === 'REBOOK') setActiveBooking(data as BookingResponse);
    await fetchTours();
    await fetchBookings();
  };

  return (
    <div className="space-y-6">
      {/* Search & Filter Hero */}
      <section className="rounded-3xl bg-gradient-to-br from-emerald-900 via-teal-800 to-emerald-700 text-white p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-widest text-emerald-200 font-semibold">
              Verified Local Kerala Excursions
            </p>
            <h2 className="text-2xl font-bold mt-1">
              Book Boat Trips, Tea-Ridge Hikes &amp; City Walks
            </h2>
          </div>
          <span className="text-xs px-3 py-1 rounded-full bg-white/15 backdrop-blur">
            Catalog source: {cacheHit ? 'Redis Cache HIT' : 'Postgres Live'}
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Alleppey, Munnar, Fort..."
            className="sm:col-span-2 px-4 py-2.5 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300"
          />
          <select
            aria-label="Language"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-white text-slate-900 text-sm"
          >
            <option value="">All Languages</option>
            <option value="en">English (en)</option>
            <option value="ml">Malayalam (ml)</option>
            <option value="hi">Hindi (hi)</option>
            <option value="fr">French (fr)</option>
          </select>
          <select
            aria-label="Category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-white text-slate-900 text-sm"
          >
            <option value="">All Tour Types</option>
            <option value="BOAT">Boat Tours</option>
            <option value="HIKE">Mountain Hikes</option>
            <option value="CITY_WALK">City Walks</option>
          </select>
        </div>

        <div className="mt-3 flex items-center justify-between text-xs text-emerald-100">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={sameDay}
              onChange={(e) => setSameDay(e.target.checked)}
              className="rounded"
            />
            Same-day departures only
          </label>
          <button
            type="button"
            onClick={() => void fetchTours()}
            className="underline hover:text-white"
          >
            Refresh seat availability
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-300 p-3 text-sm text-rose-900">
          {error}
        </div>
      )}

      {swapMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-300 p-3 text-sm font-medium text-emerald-900">
          {swapMsg}
        </div>
      )}

      {/* Prominent Cancellation Notice + One-Tap Swap */}
      {bookings
        .filter((b) => b.status === 'CANCELLED')
        .map((cancelled) => {
          const alts = alternativesByBooking[cancelled.id] ?? [];
          return (
            <section
              key={cancelled.id}
              data-testid="cancellation-alert-card"
              className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-5 shadow-md space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <StatusBadge label="WEATHER DISRUPTION — CANCELLED" tone="rose" />
                  <h3 className="text-lg font-bold text-slate-900 mt-1">
                    {cancelled.tourTitle} was cancelled for safety
                  </h3>
                  <p className="text-sm text-slate-700">
                    Choose a free one-tap reschedule below or get an instant ₹{cancelled.totalInr} refund. We never auto-move you without consent.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRebookOrRefund(cancelled.id, 'REFUND')}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-sm font-semibold text-slate-800"
                >
                  Refund ₹{cancelled.totalInr} in 1 Tap
                </button>
              </div>

              {alts.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                  {alts.slice(0, 2).map((alt) => (
                    <div
                      key={alt.departureId}
                      className="rounded-xl bg-white border border-amber-200 p-4 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-bold text-slate-900">{alt.tourTitle}</p>
                        <p className="text-xs text-slate-600">
                          {new Date(alt.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · Lang: {alt.language.toUpperCase()} · {alt.seatsRemaining} seats left
                        </p>
                        <p className="text-xs text-emerald-700 font-medium mt-0.5">{alt.reason} ({alt.matchScore}% match)</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRebookOrRefund(cancelled.id, 'REBOOK', alt.departureId)}
                        className="shrink-0 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold"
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

      {/* Prominent QR Ticket Modal/Card */}
      {activeBooking?.ticket && (
        <section className="flex flex-col items-center bg-emerald-50/70 border border-emerald-200 rounded-2xl p-6">
          <div className="w-full flex justify-between items-center max-w-md mb-3">
            <h3 className="text-base font-bold text-emerald-950">Your Instant Boarding QR Pass</h3>
            <button
              type="button"
              onClick={() => setActiveBooking(null)}
              className="text-xs text-slate-600 hover:underline"
            >
              Close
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

      {/* Checkout Drawer */}
      {selectedDep && selectedTour && (
        <section className="rounded-2xl border-2 border-emerald-700 bg-white p-5 shadow-lg space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase text-emerald-700">Instant Seat Lock (Redis Atomic Lua)</p>
              <h3 className="text-lg font-bold text-slate-900">{selectedTour.title}</h3>
              <p className="text-sm text-slate-600">
                Pickup: {selectedTour.pickupPointName} · {new Date(selectedDep.startsAt).toLocaleString()} · Guide: {selectedDep.guideName}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDep(null)}
              className="text-sm text-slate-500 hover:text-slate-800"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <label className="block text-sm">
              <span className="text-slate-600 font-medium">Seats ({selectedDep.seatsRemaining} left)</span>
              <input
                type="number"
                min={1}
                max={Math.min(8, selectedDep.seatsRemaining)}
                value={seats}
                onChange={(e) => setSeats(Math.max(1, Number(e.target.value)))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600 font-medium">Mock Payment Method</span>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as 'MOCK_UPI' | 'MOCK_CARD')}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
              >
                <option value="MOCK_UPI">UPI Instant (Mock)</option>
                <option value="MOCK_CARD">Card (Mock)</option>
              </select>
            </label>
            <button
              type="button"
              disabled={bookingBusy}
              onClick={() => void handleBook()}
              className="py-2.5 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold text-sm"
            >
              {bookingBusy ? 'Locking seats...' : `Pay ₹${selectedTour.priceInr * seats} & Issue QR`}
            </button>
          </div>
        </section>
      )}

      {/* Tours Grid */}
      {loading ? (
        <LoadingCard />
      ) : tours.length === 0 ? (
        <EmptyState
          title="No matching departures found"
          subtitle="Try clearing your language or same-day filter."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {tours.map((tour) => (
            <article
              key={tour.id}
              data-testid={`tour-card-${tour.slug}`}
              className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden flex flex-col"
            >
              <div className="relative h-44 bg-slate-200">
                {tour.coverPhotoUrl ? (
                  <img
                    src={tour.coverPhotoUrl}
                    alt={tour.title}
                    className="w-full h-full object-cover"
                  />
                ) : null}
                <div className="absolute top-3 left-3 flex gap-1.5">
                  <StatusBadge label={tour.category} tone="emerald" />
                  <StatusBadge label={`★ ${tour.avgRating}`} tone="amber" />
                </div>
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between space-y-4">
                <div>
                  <p className="text-xs font-medium text-emerald-700">{tour.locationName}</p>
                  <h3 className="text-base font-bold text-slate-900 mt-0.5">{tour.title}</h3>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-2">{tour.description}</p>
                  <p className="text-xs text-slate-500 mt-2">
                    Pickup: <span className="font-medium text-slate-700">{tour.pickupPointName}</span>
                  </p>
                </div>

                <div className="space-y-2 border-t border-slate-100 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-lg font-extrabold text-slate-900">₹{tour.priceInr}</span>
                    <span className="text-xs text-slate-500">{tour.durationMins} mins</span>
                  </div>

                  {tour.departures.map((dep) => (
                    <div
                      key={dep.id}
                      className="rounded-xl bg-stone-50 border border-slate-200 p-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-800">
                          {new Date(dep.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {dep.language.toUpperCase()}
                        </p>
                        <p className="text-slate-600">
                          {dep.status === 'CANCELLED' ? (
                            <span className="text-rose-700 font-bold">CANCELLED</span>
                          ) : (
                            <span>{dep.seatsRemaining}/{dep.capacity} seats · {dep.pickupStatus}</span>
                          )}
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenPickup?.(dep.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-medium text-slate-700"
                        >
                          Map
                        </button>
                        <button
                          type="button"
                          disabled={dep.status === 'CANCELLED' || dep.seatsRemaining <= 0}
                          onClick={() => {
                            setSelectedTour(tour);
                            setSelectedDep(dep);
                            setSeats(1);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white font-semibold"
                        >
                          {dep.status === 'CANCELLED' ? 'Halted' : dep.seatsRemaining <= 0 ? 'Full' : 'Book'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* My Bookings Strip */}
      {bookings.length > 0 && (
        <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
          <h3 className="text-base font-bold text-slate-900">My Tickets &amp; Bookings</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {bookings.map((b) => (
              <div
                key={b.id}
                className="rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-bold text-slate-900">{b.tourTitle}</p>
                  <p className="text-xs text-slate-600">
                    {b.seats} seat(s) · ₹{b.totalInr} · Status: <span className="font-semibold">{b.status}</span>
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenPickup?.(b.departureId)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
                  >
                    Live Pickup
                  </button>
                  {b.ticket && b.status === 'CONFIRMED' && (
                    <button
                      type="button"
                      onClick={() => setActiveBooking(b)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                    >
                      Show QR
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export default TourSearchApp;
