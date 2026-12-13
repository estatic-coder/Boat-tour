import {
  BadGatewayException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpException,
  OnModuleDestroy,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Redis } from 'ioredis';
import { DEMO_IDS, type DemoScenario } from '@excursions/shared-types';
import { type AuthUser, JwtAuthGuard, Roles, RolesGuard, signAuthJwt } from './auth.js';

@Controller('api/v1')
export class BffController implements OnModuleDestroy {
  private readonly redisSub = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
  private readonly redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');

  private readonly cbUrl = process.env.CATALOG_BOOKING_URL ?? 'http://localhost:3001';
  private readonly toUrl = process.env.TRACKING_OPS_URL ?? 'http://localhost:3002';
  private readonly waiUrl = process.env.WEATHER_AI_URL ?? 'http://localhost:3003';
  private readonly lsUrl = process.env.LEGACY_SYNC_URL ?? 'http://localhost:3004';
  private readonly javaUrl = process.env.LEGACY_JAVA_URL ?? 'http://localhost:3005';

  async onModuleDestroy(): Promise<void> {
    await this.redisSub.quit();
    await this.redis.quit();
  }

  private async proxy<T = unknown>(url: string, init?: RequestInit): Promise<T> {
    let res: globalThis.Response;
    try {
      res = await fetch(url, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          ...(init?.headers ?? {}),
        },
        signal: AbortSignal.timeout(15000),
      });
    } catch (err) {
      throw new BadGatewayException(`Upstream unavailable: ${err instanceof Error ? err.message : String(err)}`);
    }
    const text = await res.text();
    let data: unknown = text;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      // plain text / csv
    }
    if (!res.ok) {
      const msg = typeof data === 'object' && data && 'message' in data ? (data as any).message : text;
      throw new HttpException(msg || 'Upstream error', res.status);
    }
    return data as T;
  }

  private async checkRateLimit(key: string, limit = 60): Promise<void> {
    try {
      const rk = `ratelimit:${key}`;
      const count = await this.redis.incr(rk);
      if (count === 1) await this.redis.expire(rk, 60);
      if (count > limit) {
        throw new HttpException('Rate limit exceeded', 429);
      }
    } catch (err) {
      if (err instanceof HttpException) throw err;
    }
  }

  @Get('health')
  async health() {
    const checks = await Promise.allSettled([
      this.proxy(`${this.cbUrl}/internal/health`),
      this.proxy(`${this.toUrl}/internal/health`),
      this.proxy(`${this.waiUrl}/internal/health`),
      this.proxy(`${this.lsUrl}/internal/health`),
      this.proxy(`${this.javaUrl}/health`),
    ]);
    return {
      bff: 'ok',
      services: checks.map((c) => (c.status === 'fulfilled' ? c.value : { status: 'degraded' })),
    };
  }

  @Post('auth/login')
  async login(@Body() body: { email: string; password: string }, @Req() req: Request) {
    await this.checkRateLimit(`login:${req.ip}`, 30);
    const user = await this.proxy<{ id: string; email: string; fullName: string; role: 'TOURIST' | 'GUIDE' | 'ADMIN' }>(
      `${this.cbUrl}/internal/auth/verify`,
      { method: 'POST', body: JSON.stringify(body) },
    );
    return { accessToken: signAuthJwt(user), user };
  }

  @Get('tours')
  async listTours(
    @Query('sameDay') sameDay?: string,
    @Query('language') language?: string,
    @Query('category') category?: string,
    @Query('q') q?: string,
  ) {
    const qs = new URLSearchParams();
    if (sameDay) qs.set('sameDay', sameDay);
    if (language) qs.set('language', language);
    if (category) qs.set('category', category);
    if (q) qs.set('q', q);
    return this.proxy(`${this.cbUrl}/internal/tours?${qs.toString()}`);
  }

  @Get('tours/:tourId')
  getTourDetail(@Param('tourId') tourId: string) {
    return this.proxy(`${this.cbUrl}/internal/tours/${tourId}`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TOURIST', 'ADMIN')
  @Get('bookings')
  listBookings(@Req() req: Request & { user: AuthUser }) {
    return this.proxy(`${this.cbUrl}/internal/bookings?userId=${req.user.sub}&role=${req.user.role}`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TOURIST', 'ADMIN')
  @Post('bookings')
  async createBooking(
    @Req() req: Request & { user: AuthUser },
    @Body() body: Record<string, unknown>,
    @Headers('idempotency-key') idempotencyKey: string,
  ) {
    await this.checkRateLimit(`book:${req.user.sub}`, 25);
    return this.proxy(`${this.cbUrl}/internal/bookings`, {
      method: 'POST',
      headers: { 'idempotency-key': idempotencyKey ?? '' },
      body: JSON.stringify({ ...body, userId: req.user.sub }),
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TOURIST', 'ADMIN')
  @Get('bookings/:bookingId/alternatives')
  findAlternatives(@Param('bookingId') bookingId: string) {
    return this.proxy(`${this.cbUrl}/internal/bookings/${bookingId}/alternatives`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TOURIST', 'ADMIN')
  @Post('bookings/:bookingId/rebook-or-refund')
  rebookOrRefund(
    @Param('bookingId') bookingId: string,
    @Req() req: Request & { user: AuthUser },
    @Body() body: Record<string, unknown>,
    @Headers('idempotency-key') idempotencyKey: string,
  ) {
    return this.proxy(`${this.cbUrl}/internal/bookings/${bookingId}/rebook-or-refund`, {
      method: 'POST',
      headers: { 'idempotency-key': idempotencyKey ?? '' },
      body: JSON.stringify({ ...body, userId: req.user.sub, role: req.user.role }),
    });
  }

  @Get('share/:token')
  async sharePickupStatus(@Param('token') token: string) {
    try {
      return await this.proxy(`${this.cbUrl}/internal/share/${token}`);
    } catch (err) {
      if (err instanceof HttpException && err.getStatus() === 410) {
        throw new HttpException(
          { error: { code: 'SHARE_LINK_EXPIRED', message: 'This pickup share link has expired.' } },
          410,
        );
      }
      throw err;
    }
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TOURIST', 'ADMIN')
  @Post('bookings/:bookingId/weather-guard')
  setWeatherGuardPost(
    @Param('bookingId') bookingId: string,
    @Req() req: Request & { user: AuthUser },
    @Body() body: Record<string, unknown>,
  ) {
    return this.proxy(`${this.cbUrl}/internal/bookings/${bookingId}/weather-guard`, {
      method: 'POST',
      body: JSON.stringify({ ...body, userId: req.user.sub, role: req.user.role }),
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TOURIST', 'ADMIN')
  @Put('bookings/:bookingId/weather-guard')
  setWeatherGuardPut(
    @Param('bookingId') bookingId: string,
    @Req() req: Request & { user: AuthUser },
    @Body() body: Record<string, unknown>,
  ) {
    return this.proxy(`${this.cbUrl}/internal/bookings/${bookingId}/weather-guard`, {
      method: 'PUT',
      body: JSON.stringify({ ...body, userId: req.user.sub, role: req.user.role }),
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TOURIST', 'ADMIN')
  @Post('bookings/:bookingId/share-link')
  createShareLink(
    @Param('bookingId') bookingId: string,
    @Req() req: Request & { user: AuthUser },
    @Body() body: Record<string, unknown>,
  ) {
    return this.proxy(`${this.cbUrl}/internal/bookings/${bookingId}/share-link`, {
      method: 'POST',
      body: JSON.stringify({ ...body, userId: req.user.sub, role: req.user.role }),
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TOURIST')
  @Post('waitlist')
  joinWaitlist(@Req() req: Request & { user: AuthUser }, @Body() body: Record<string, unknown>) {
    return this.proxy(`${this.cbUrl}/internal/waitlist`, {
      method: 'POST',
      body: JSON.stringify({ ...body, userId: req.user.sub, role: req.user.role }),
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TOURIST', 'ADMIN')
  @Delete('waitlist/:entryId')
  leaveWaitlist(@Param('entryId') entryId: string, @Req() req: Request & { user: AuthUser }) {
    return this.proxy(
      `${this.cbUrl}/internal/waitlist/${entryId}?userId=${req.user.sub}&role=${req.user.role}`,
      { method: 'DELETE' },
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TOURIST')
  @Get('waitlist/offers')
  listWaitlistOffers(@Req() req: Request & { user: AuthUser }) {
    return this.proxy(`${this.cbUrl}/internal/waitlist/offers?userId=${req.user.sub}`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TOURIST')
  @Post('waitlist/offers/:offerId/accept')
  acceptWaitlistOffer(
    @Param('offerId') offerId: string,
    @Req() req: Request & { user: AuthUser },
    @Body() body: Record<string, unknown>,
    @Headers('idempotency-key') idempotencyKey: string,
  ) {
    return this.proxy(`${this.cbUrl}/internal/waitlist/offers/${offerId}/accept`, {
      method: 'POST',
      headers: { 'idempotency-key': idempotencyKey ?? '' },
      body: JSON.stringify({ ...body, userId: req.user.sub, role: req.user.role }),
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TOURIST')
  @Post('waitlist/offers/:offerId/decline')
  declineWaitlistOffer(
    @Param('offerId') offerId: string,
    @Req() req: Request & { user: AuthUser },
    @Body() body: Record<string, unknown>,
  ) {
    return this.proxy(`${this.cbUrl}/internal/waitlist/offers/${offerId}/decline`, {
      method: 'POST',
      body: JSON.stringify({ ...body, userId: req.user.sub, role: req.user.role }),
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('admin/recovery-metrics')
  recoveryMetrics() {
    return this.proxy(`${this.cbUrl}/internal/admin/recovery-metrics`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('admin/departures/:departureId/guide-replacements')
  guideReplacements(@Param('departureId') departureId: string) {
    return this.proxy(`${this.cbUrl}/internal/admin/departures/${departureId}/guide-replacements`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('admin/departures/:departureId/guide-replacements/:recommendationId/approve')
  approveGuideReplacement(
    @Param('departureId') departureId: string,
    @Param('recommendationId') recommendationId: string,
    @Req() req: Request & { user: AuthUser },
    @Body() body: Record<string, unknown>,
  ) {
    return this.proxy(
      `${this.cbUrl}/internal/admin/departures/${departureId}/guide-replacements/${recommendationId}/approve`,
      {
        method: 'POST',
        body: JSON.stringify({ ...body, actorId: req.user.sub, role: req.user.role }),
      },
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('GUIDE', 'ADMIN')
  @Get('guide/offline-bundle')
  offlineBundle(@Req() req: Request & { user: AuthUser }, @Query('departureId') departureId?: string) {
    const qs = new URLSearchParams({ userId: req.user.sub, role: req.user.role });
    if (departureId) qs.set('departureId', departureId);
    return this.proxy(`${this.cbUrl}/internal/guide/offline-bundle?${qs.toString()}`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('GUIDE', 'ADMIN')
  @Get('tickets/public-key')
  ticketsPublicKey() {
    return this.proxy(`${this.cbUrl}/internal/tickets/public-key`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('GUIDE', 'ADMIN')
  @Post('guide/checkins/sync')
  syncCheckins(@Req() req: Request & { user: AuthUser }, @Body() body: Record<string, unknown>) {
    return this.proxy(`${this.toUrl}/internal/guide/checkins/sync`, {
      method: 'POST',
      body: JSON.stringify({ ...body, userId: req.user.sub, role: req.user.role }),
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TOURIST', 'GUIDE', 'ADMIN')
  @Post('concierge/query')
  conciergeQuery(@Body() body: Record<string, unknown>) {
    return this.proxy(`${this.waiUrl}/internal/concierge/query`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  @Get('departures/:departureId/route')
  departureRoute(@Param('departureId') departureId: string) {
    return this.proxy(`${this.toUrl}/internal/departures/${departureId}/route`);
  }

  @Get('departures/:departureId/trip')
  departureTrip(@Param('departureId') departureId: string) {
    return this.proxy(`${this.toUrl}/internal/departures/${departureId}/trip`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TOURIST', 'GUIDE', 'ADMIN')
  @Put('me/voice-consent')
  putVoiceConsent(@Req() req: Request & { user: AuthUser }, @Body() body: Record<string, unknown>) {
    return this.proxy(`${this.cbUrl}/internal/users/${req.user.sub}/voice-consent`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TOURIST', 'GUIDE', 'ADMIN')
  @Get('users/me/voice-preferences')
  getVoicePreferences(@Req() req: Request & { user: AuthUser }) {
    return this.proxy(`${this.cbUrl}/internal/users/${req.user.sub}/voice-preferences`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TOURIST', 'GUIDE', 'ADMIN')
  @Patch('users/me/voice-preferences')
  patchVoicePreferences(@Req() req: Request & { user: AuthUser }, @Body() body: Record<string, unknown>) {
    return this.proxy(`${this.cbUrl}/internal/users/${req.user.sub}/voice-consent`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  }

  @Post('voice/calls/:callId/respond')
  respondToVoiceCall(
    @Param('callId') callId: string,
    @Body() body: Record<string, unknown>,
    @Headers('x-call-token') callToken: string,
  ) {
    return this.proxy(`${this.toUrl}/internal/voice/calls/${callId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ ...body, token: callToken ?? '' }),
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('admin/voice-campaigns')
  voiceCampaigns() {
    return this.proxy(`${this.toUrl}/internal/admin/voice-campaigns`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('admin/voice-campaigns/:campaignId')
  voiceCampaignDetail(@Param('campaignId') campaignId: string) {
    return this.proxy(`${this.toUrl}/internal/admin/voice-campaigns/${campaignId}`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('admin/voice-campaigns/:campaignId/retry-failed')
  retryFailedCampaign(@Param('campaignId') campaignId: string) {
    return this.proxy(`${this.toUrl}/internal/admin/voice-campaigns/${campaignId}/retry-failed`, { method: 'POST' });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('admin/departures/:departureId/weather-cancellation-calls')
  async triggerWeatherCancellationCalls(
    @Param('departureId') departureId: string,
    @Req() req: Request & { user: AuthUser },
    @Body() body: { reason?: string; cancelTrip?: boolean },
  ) {
    const reason = body?.reason?.trim() || 'Cancelled due to unclear and unsafe weather conditions';
    if (body?.cancelTrip !== false) {
      await this.proxy(`${this.waiUrl}/internal/weather/cancel/${departureId}`, {
        method: 'POST',
        body: JSON.stringify({ reason, actorId: req.user.sub }),
      });
    }
    return this.proxy(`${this.toUrl}/internal/admin/departures/${departureId}/weather-cancellation-calls`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('GUIDE', 'ADMIN')
  @Get('guide/departures/:departureId/call-responses')
  guideCallResponses(@Param('departureId') departureId: string) {
    return this.proxy(`${this.toUrl}/internal/guide/departures/${departureId}/call-responses`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('GUIDE', 'ADMIN')
  @Get('guide/departures/:departureId/alerts-summary')
  guideAlertsSummary(@Param('departureId') departureId: string) {
    return this.proxy(`${this.toUrl}/internal/guide/departures/${departureId}/alerts-summary`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('GUIDE', 'ADMIN')
  @Post('guide/departures/:departureId/wait-grace')
  waitGrace(@Param('departureId') departureId: string, @Body() body: Record<string, unknown>) {
    return this.proxy(`${this.toUrl}/internal/guide/departures/${departureId}/wait-grace`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  @Post('webhooks/voice/status')
  voiceStatusWebhook(@Body() body: Record<string, unknown>, @Headers('x-voice-signature') signature: string) {
    return this.proxy(`${this.toUrl}/internal/webhooks/voice/status`, {
      method: 'POST',
      body: JSON.stringify({ ...body, signature: signature ?? '' }),
    });
  }

  @Post('webhooks/voice/dtmf')
  voiceDtmfWebhook(@Body() body: Record<string, unknown>, @Headers('x-voice-signature') signature: string) {
    return this.proxy(`${this.toUrl}/internal/webhooks/voice/dtmf`, {
      method: 'POST',
      body: JSON.stringify({ ...body, signature: signature ?? '' }),
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('demo/sail')
  demoSail(@Body() body: Record<string, unknown>) {
    return this.proxy(`${this.toUrl}/internal/demo/sail`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('demo/trigger-arrival-calls')
  demoTriggerArrivalCalls(@Body() body: Record<string, unknown>) {
    return this.proxy(`${this.toUrl}/internal/demo/trigger-arrival-calls`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  @Get('departures/:departureId/pickup')
  getPickup(@Param('departureId') departureId: string) {
    return this.proxy(`${this.toUrl}/internal/departures/${departureId}/pickup`);
  }

  @Get('departures/:departureId/pickup/stream')
  async streamPickup(@Param('departureId') departureId: string, @Res() res: Response) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const sub = this.redisSub.duplicate();
    const channel = `sse:pickup:${departureId}`;
    await sub.subscribe(channel);
    sub.on('message', (_ch, msg) => {
      res.write(`event: pickup\ndata: ${msg}\n\n`);
    });

    // Send initial snapshot immediately
    try {
      const snap = await this.proxy(`${this.toUrl}/internal/departures/${departureId}/pickup`);
      res.write(`event: snapshot\ndata: ${JSON.stringify(snap)}\n\n`);
    } catch {
      // ignore
    }

    const heartbeat = setInterval(() => res.write(': keepalive\n\n'), 10000);
    res.on('close', () => {
      clearInterval(heartbeat);
      void sub.unsubscribe(channel).finally(() => sub.quit());
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TOURIST', 'ADMIN')
  @Get('notifications')
  listNotifications(@Req() req: Request & { user: AuthUser }) {
    return this.proxy(`${this.waiUrl}/internal/notifications?userId=${req.user.sub}`);
  }

  @Get('departures/:departureId/health')
  departureHealth(@Param('departureId') departureId: string) {
    return this.proxy(`${this.waiUrl}/internal/departures/${departureId}/health`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('decisions/verify-chain')
  verifyDecisionChain() {
    return this.proxy(`${this.waiUrl}/internal/decisions/verify-chain`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TOURIST', 'ADMIN')
  @Get('decisions/:decisionId/receipt')
  decisionReceipt(@Param('decisionId') decisionId: string, @Req() req: Request & { user: AuthUser }) {
    return this.proxy(
      `${this.waiUrl}/internal/decisions/${decisionId}/receipt?userId=${req.user.sub}&role=${req.user.role}`,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('GUIDE', 'ADMIN')
  @Get('guide/departures')
  guideDepartures(@Req() req: Request & { user: AuthUser }) {
    return this.proxy(`${this.toUrl}/internal/guide/departures?userId=${req.user.sub}&role=${req.user.role}`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('GUIDE', 'ADMIN')
  @Post('guide/checkin/verify')
  verifyCheckin(@Req() req: Request & { user: AuthUser }, @Body() body: { departureId: string; qrPayload: string }) {
    return this.proxy(`${this.toUrl}/internal/guide/checkin/verify`, {
      method: 'POST',
      body: JSON.stringify({ ...body, actorUserId: req.user.sub }),
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('GUIDE', 'ADMIN')
  @Post('guide/departures/:departureId/arrive')
  guideArrive(@Param('departureId') departureId: string) {
    return this.proxy(`${this.toUrl}/internal/departures/${departureId}/pickup/arrive`, { method: 'POST' });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('admin/weather/evaluate/:departureId')
  evaluateWeather(@Param('departureId') departureId: string, @Body() body: Record<string, unknown>) {
    return this.proxy(`${this.waiUrl}/internal/weather/evaluate/${departureId}`, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('admin/weather/decisions')
  listWeatherDecisions() {
    return this.proxy(`${this.waiUrl}/internal/weather/decisions`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('admin/weather/decisions/:decisionId/override')
  overrideWeather(
    @Param('decisionId') decisionId: string,
    @Req() req: Request & { user: AuthUser },
    @Body() body: { action: 'APPROVE_CANCEL' | 'KEEP_ACTIVE'; reason: string },
  ) {
    return this.proxy(`${this.waiUrl}/internal/weather/decisions/${decisionId}/override`, {
      method: 'POST',
      body: JSON.stringify({ ...body, actorId: req.user.sub }),
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('admin/alerts')
  alerts() {
    return this.proxy(`${this.toUrl}/internal/admin/alerts`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('admin/audit-logs')
  auditLogs() {
    return this.proxy(`${this.toUrl}/internal/admin/audit-logs`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('admin/legacy/import')
  legacyImport(@Body() body?: { filename?: string; content?: string }) {
    if (body?.content) {
      return this.proxy(`${this.lsUrl}/internal/legacy/upload`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
    }
    return this.proxy(`${this.lsUrl}/internal/legacy/poll`, { method: 'POST' });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('admin/legacy/status')
  legacyStatus() {
    return this.proxy(`${this.lsUrl}/internal/legacy/status`);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('admin/legacy/export')
  legacyExport() {
    return this.proxy(`${this.lsUrl}/internal/legacy/export`);
  }

  @Post('admin/demo/reset-cli')
  resetCli() {
    return this.proxy(`${this.cbUrl}/internal/demo/reset`, { method: 'POST' });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('admin/demo/trigger')
  async triggerDemo(@Body() body: { scenario: DemoScenario; departureId?: string }) {
    const depId = body.departureId ?? DEMO_IDS.departures.alleppeyMorning;
    switch (body.scenario) {
      case 'RESET_DEMO':
        return this.proxy(`${this.cbUrl}/internal/demo/reset`, { method: 'POST' });
      case 'START_PICKUP_BUS':
        return this.proxy(`${this.toUrl}/internal/departures/${depId}/pickup/start`, { method: 'POST' });
      case 'MARK_PICKUP_ARRIVED':
        return this.proxy(`${this.toUrl}/internal/departures/${depId}/pickup/arrive`, { method: 'POST' });
      case 'INJECT_ALLEPPEY_RAIN':
        return this.proxy(`${this.waiUrl}/internal/weather/evaluate/${depId}`, {
          method: 'POST',
          body: JSON.stringify({ injectedFixture: 'SEVERE_ALLEPPEY_SQUALL', policyAutoCancel: true }),
        });
      case 'ADVANCE_CLOCK_MISSING_GUIDE':
        return this.proxy(`${this.toUrl}/internal/demo/advance-clock`, {
          method: 'POST',
          body: JSON.stringify({ minutes: 25 }),
        });
      case 'RUN_LEGACY_CSV_SYNC': {
        const exported = await this.proxy(`${this.javaUrl}/export-batch`, { method: 'POST' });
        const synced = await this.proxy(`${this.lsUrl}/internal/legacy/poll`, { method: 'POST' });
        return { exported, synced };
      }
      default:
        throw new HttpException('Unknown demo scenario', 400);
    }
  }
}
