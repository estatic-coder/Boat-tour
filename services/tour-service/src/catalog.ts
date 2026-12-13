import type { Pool } from 'pg';
import type { Redis } from 'ioredis';
import type { Db } from 'mongodb';
import { z } from 'zod';
export const day = (time = Date.now()) => new Date(time + 19800000).toISOString().slice(0, 10);
export const filters = z.object({
  date: z.string().date().optional(),
  sameDay: z.enum(['true', 'false']).optional(),
  language: z.enum(['en', 'ml', 'hi', 'fr']).optional(),
  category: z.enum(['HIKE', 'BOAT', 'CITY_WALK']).optional(),
  availability: z.enum(['available', 'any']).default('available'),
  q: z.string().trim().max(128).optional(),
  location: z.string().max(128).optional(),
  tourId: z.string().uuid().optional(),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
interface Departure {
  id: string;
  tourId: string;
  startsAt: string;
  endsAt: string;
  language: string;
  status: string;
  seatsRemaining: number;
  guideStatus: string;
  guideArrivedAt: string | null;
  pickupPoint: { id: string; lat: number; lng: number; name: string };
}
interface Summary {
  id: string;
  title: string;
  locationName: string;
  category: string;
  priceInr: number;
  departures: Departure[];
  coverPhotoUrl?: string;
  avgRating?: number;
}
export function matches(
  t: Pick<Summary, 'title' | 'locationName' | 'category' | 'id'>,
  input: z.output<typeof filters>,
) {
  return (
    (!input.category || input.category === t.category) &&
    (!input.tourId || input.tourId === t.id) &&
    (!input.location || t.locationName.toLowerCase().includes(input.location.toLowerCase())) &&
    (!input.q || [t.title, t.locationName, t.category].join(' ').toLowerCase().includes(input.q.toLowerCase()))
  );
}
export class Catalog {
  constructor(
    readonly db: Pool,
    readonly redis: Redis,
    readonly mongo: Db,
    readonly ttl = 60,
  ) {}
  async load(date?: string, tour?: string, dep?: string) {
    const key = date ? 'departures:' + date : null;
    const hit = key ? await this.redis.get(key).catch(() => null) : null;
    if (hit) return JSON.parse(hit) as Summary[];
    const { rows } = await this.db.query<Summary>(
      `
 SELECT t.id,t.slug,t.title,t.description,t.category,t.location_name AS "locationName",t.languages,t.price_inr AS "priceInr",t.duration_mins AS "durationMins",
 json_agg(json_build_object('id',d.id,'tourId',t.id,'guideId',g.id,'guideName',u.full_name,'startsAt',d.starts_at,'endsAt',d.ends_at,'language',d.language,'capacity',d.capacity,'seatsRemaining',d.seats_remaining,
 'status',CASE WHEN d.status='BOARDING' THEN 'SCHEDULED' WHEN d.status IN ('EN_ROUTE','ARRIVED') THEN 'DEPARTED' ELSE d.status END,
 'guideStatus',d.pickup_status,'guideArrivedAt',d.guide_arrived_at,'pickupPoint',json_build_object('id',t.id,'name',t.pickup_point_name,'lat',t.pickup_lat,'lng',t.pickup_lng))
 ORDER BY d.starts_at,d.id) AS departures
 FROM tours t JOIN departures d ON d.tour_id=t.id JOIN guides g ON g.id=d.guide_id JOIN users u ON u.id=g.user_id
 WHERE ($1::date IS NULL OR (d.starts_at AT TIME ZONE 'Asia/Kolkata')::date=$1)
 AND ($2::uuid IS NULL OR t.id=$2) AND ($3::uuid IS NULL OR d.id=$3) GROUP BY t.id ORDER BY t.title`,
      [date, tour, dep],
    );
    if (rows.length) {
      const ids = rows.map((r) => r.id);
      try {
        const [photos, ratings] = await Promise.all([
          this.mongo
            .collection('tour_photos')
            .find({ tourId: { $in: ids }, isCover: true })
            .toArray(),
          this.mongo
            .collection('reviews')
            .aggregate([
              { $match: { tourId: { $in: ids } } },
              { $group: { _id: '$tourId', rating: { $avg: '$rating' } } },
            ])
            .toArray(),
        ]);
        for (const row of rows) {
          row.coverPhotoUrl = photos.find((p) => p.tourId === row.id)?.url;
          row.avgRating = ratings.find((r) => r._id === row.id)?.rating;
        }
      } catch {
        console.warn('Tour media unavailable');
      }
    }
    if (key) await this.redis.set(key, JSON.stringify(rows), 'EX', this.ttl).catch(() => null);
    return rows;
  }
  async search(query: unknown, all = false) {
    const f = filters.parse(query);
    const rows = await this.load(f.sameDay === 'true' ? day() : (f.date ?? day()));
    const start = (f.page - 1) * f.pageSize;
    return rows
      .filter((t) => matches(t, f))
      .map((t) => ({
        ...t,
        departures: t.departures.filter(
          (d) =>
            (!f.language || d.language === f.language) &&
            (all ||
              f.availability === 'any' ||
              (d.seatsRemaining > 0 && d.status === 'SCHEDULED' && Date.parse(d.startsAt) > Date.now())),
        ),
      }))
      .filter((t) => t.departures.length)
      .slice(start, start + f.pageSize);
  }
}
