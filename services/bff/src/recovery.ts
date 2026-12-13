import { randomUUID, randomBytes, createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { fail, uuid, type Actor } from './policy.js';
import { tx, emit, type Operations } from './operations.js';
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
export class Recovery {
  constructor(
    private db: Pool,
    private ops: Operations,
  ) {}
  async share(a: Actor, id: string, body: unknown) {
    if (a.role !== 'tourist') fail('FORBIDDEN', 403);
    const { expiresInMinutes } = z
      .object({ expiresInMinutes: z.number().int().min(5).max(1440).default(240) })
      .strict()
      .parse(body ?? {});
    const shareToken = randomBytes(16).toString('base64url');
    const expiresAt = new Date(Date.now() + expiresInMinutes * 60000);
    const url = new URL('/share/' + shareToken, process.env.WEB_ORIGIN ?? 'http://localhost:5173').href;
    return tx(this.db, async (c) => {
      const {
        rows: [b],
      } = await c.query(
        "SELECT departure_id FROM bookings WHERE id=$1 AND user_id=$2 AND status IN ('CONFIRMED','CHECKED_IN') FOR UPDATE",
        [uuid.parse(id), a.sub],
      );
      if (!b) fail('NOT_FOUND', 404);
      await c.query('UPDATE share_links SET revoked_at=now() WHERE booking_id=$1 AND revoked_at IS NULL', [id]);
      await c.query('INSERT INTO share_links(id,booking_id,token_hash,expires_at) VALUES($1,$2,$3,$4)', [
        randomUUID(),
        id,
        digest(shareToken),
        expiresAt,
      ]);
      return { bookingId: id, departureId: b.departure_id, shareToken, expiresAt, url };
    });
  }
  async read(token: string) {
    const {
      rows: [r],
    } = await this.db.query(
      `SELECT d.id,t.title,d.starts_at,s.expires_at,(s.revoked_at IS NOT NULL OR s.expires_at<=now() OR b.status NOT IN ('CONFIRMED','CHECKED_IN') OR d.status IN ('CANCELLED','COMPLETED')) AS expired
 FROM share_links s JOIN bookings b ON b.id=s.booking_id JOIN departures d ON d.id=b.departure_id JOIN tours t ON t.id=d.tour_id WHERE s.token_hash=$1`,
      [digest(token)],
    );
    if (!r) fail('NOT_FOUND', 404);
    if (r.expired) fail('SHARE_EXPIRED', 410);
    const p = await this.ops.pickup(r.id);
    return {
      departureId: r.id,
      tourTitle: r.title,
      startsAt: r.starts_at,
      guideStatus: p.guideStatus,
      pickupPoint: p.pickupPoint,
      lastReportedLocation: p.lastReportedLocation,
      etaMinutes: p.etaMinutes,
      statusLabel: p.guideStatus.replaceAll('_', ' '),
      expiresAt: r.expires_at,
    };
  }
  private async eligible(c: PoolClient, dep: string) {
    // Estimate proximity from the guide's last scheduled pickup. No tourist positions.
    return (
      await c.query(
        `
 SELECT g.id,g.languages,u.full_name AS name,
 (SELECT count(*)::int FROM departures x WHERE x.guide_id=g.id AND x.starts_at::date=d.starts_at::date AND x.status<>'CANCELLED') AS workload,
 (SELECT 111*sqrt(power(t.pickup_lat-y.pickup_lat,2)+power((t.pickup_lng-y.pickup_lng)*cos(radians(t.pickup_lat)),2))
 FROM departures x JOIN tours y ON y.id=x.tour_id WHERE x.guide_id=g.id AND x.ends_at<=d.starts_at AND x.status<>'CANCELLED' ORDER BY x.ends_at DESC LIMIT 1) AS distance
 FROM departures d JOIN tours t ON t.id=d.tour_id JOIN guides g ON g.id<>d.guide_id AND d.language=ANY(g.languages) JOIN users u ON u.id=g.user_id
 WHERE d.id=$1 AND d.status='SCHEDULED' AND g.verified AND NOT EXISTS(SELECT 1 FROM departures x WHERE x.guide_id=g.id AND x.status<>'CANCELLED' AND x.starts_at<d.ends_at AND x.ends_at>d.starts_at)
 ORDER BY g.id`,
        [dep],
      )
    ).rows;
  }
  async replacements(dep: string, approve?: { id: string; by: string }) {
    return tx(this.db, async (c) => {
      const {
        rows: [d],
      } = await c.query('SELECT * FROM departures WHERE id=$1 FOR UPDATE', [uuid.parse(dep)]);
      if (!d) fail('NOT_FOUND', 404);
      const list = async () =>
        (
          await c.query(
            `SELECT r.id AS "recommendationId",r.departure_id AS "departureId",g.id AS "guideId",u.full_name AS "guideName",g.languages,r.match_score AS "matchScore",r.reason,r.status,r.created_at AS "createdAt" FROM guide_replacement_recommendations r JOIN guides g ON g.id=r.guide_id JOIN users u ON u.id=g.user_id WHERE r.departure_id=$1 AND r.status<>'REJECTED' ORDER BY r.match_score DESC,r.id`,
            [dep],
          )
        ).rows;
      const previous = await list();
      const done = previous.find((r) => r.status === 'APPROVED');
      if (done) {
        if (approve && done.recommendationId !== approve.id) fail('ALREADY_ASSIGNED', 409);
        return approve ? done : [done];
      }
      if (approve) {
        const record = previous.find((r) => r.recommendationId === uuid.parse(approve.id));
        if (!record) fail('NOT_FOUND', 404);
        await c.query('SELECT id FROM guides WHERE id=$1 FOR UPDATE', [record.guideId]);
        if (
          !d.missing_guide_alerted ||
          d.pickup_status !== 'NOT_STARTED' ||
          !(await this.eligible(c, dep)).some((g) => g.id === record.guideId)
        )
          fail('GUIDE_UNAVAILABLE', 409);
        await c.query('UPDATE departures SET guide_id=$2,missing_guide_alerted=false WHERE id=$1', [
          dep,
          record.guideId,
        ]);
        await c.query(
          "UPDATE guide_replacement_recommendations SET status=CASE WHEN id=$2 THEN 'APPROVED' ELSE 'REJECTED' END,approved_by=CASE WHEN id=$2 THEN $3::uuid END WHERE departure_id=$1",
          [dep, approve.id, approve.by],
        );
        await emit(c, 'guide.replacement.approved', dep, {
          departureId: dep,
          guideId: record.guideId,
          recommendationId: approve.id,
          approvedBy: approve.by,
          approvedAt: new Date().toISOString(),
        });
        return { ...record, status: 'APPROVED' };
      }
      if (!d.missing_guide_alerted || d.pickup_status !== 'NOT_STARTED') return [];
      const eligible = await this.eligible(c, dep);
      await c.query(
        "UPDATE guide_replacement_recommendations SET status='REJECTED' WHERE departure_id=$1 AND status='RECOMMENDED' AND NOT(guide_id=ANY($2::uuid[]))",
        [dep, eligible.map((g) => g.id)],
      );
      for (const g of eligible) {
        const score = Math.max(0, 100 - Math.min(g.distance ?? 50, 50) - Math.min(50, g.workload * 10));
        const reason =
          d.language +
          ' · ' +
          g.workload +
          ' assignments · ' +
          (g.distance === null ? 'prior pickup unknown' : Math.round(g.distance) + ' km from prior pickup');
        const match = previous.find((r) => r.guideId === g.id);
        if (match)
          await c.query('UPDATE guide_replacement_recommendations SET match_score=$2,reason=$3 WHERE id=$1', [
            match.recommendationId,
            score,
            reason,
          ]);
        else {
          const recommendationId = randomUUID();
          await c.query(
            "INSERT INTO guide_replacement_recommendations(id,departure_id,guide_id,match_score,reason,status) VALUES($1,$2,$3,$4,$5,'RECOMMENDED')",
            [recommendationId, dep, g.id, score, reason],
          );
          await emit(c, 'guide.replacement.recommended', dep, {
            recommendationId,
            departureId: dep,
            guideId: g.id,
            matchScore: score,
          });
        }
      }
      return list();
    });
  }
}
