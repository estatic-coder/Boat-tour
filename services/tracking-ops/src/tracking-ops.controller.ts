import { BadRequestException, Body, Controller, Get, Header, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { TrackingOpsService } from './tracking-ops.service.js';

const VerifySchema = z.object({
  departureId: z.string().uuid(),
  qrPayload: z.string().min(10),
  actorUserId: z.string().uuid(),
});

@Controller('internal')
export class TrackingOpsController {
  constructor(private readonly svc: TrackingOpsService) {}

  @Get('metrics')
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  metrics() {
    return this.svc.metricsText();
  }

  @Get('health')
  health() {
    return this.svc.health();
  }

  @Post('departures/:id/pickup/start')
  startPickup(@Param('id') id: string) {
    return this.svc.startPickupSimulation(id);
  }

  @Post('departures/:id/pickup/arrive')
  arrivePickup(@Param('id') id: string) {
    return this.svc.markPickupArrived(id);
  }

  @Get('departures/:id/pickup')
  getPickup(@Param('id') id: string) {
    return this.svc.getPickupSnapshot(id);
  }

  @Get('guide/departures')
  guideDepartures(@Query('userId') userId: string, @Query('role') role: string) {
    return this.svc.listGuideDepartures(userId, role);
  }

  @Post('guide/checkin/verify')
  verifyCheckin(@Body() body: unknown) {
    const parsed = VerifySchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.svc.verifyCheckin(parsed.data);
  }

  @Post('guide/checkins/sync')
  syncCheckins(
    @Body() body: {
      deviceId: string;
      userId?: string;
      role?: string;
      entries: Array<{ ticketId: string; departureId: string; checkedInAt: string; kid: string; signature: string }>;
    },
  ) {
    return this.svc.syncOfflineCheckins({
      deviceId: body.deviceId ?? 'unknown-device',
      userId: body.userId ?? '',
      role: body.role ?? '',
      entries: body.entries ?? [],
    });
  }

  @Get('departures/:departureId/route')
  getRoute(@Param('departureId') departureId: string) {
    return this.svc.getRoute(departureId);
  }

  @Get('departures/:departureId/trip')
  getTrip(@Param('departureId') departureId: string) {
    return this.svc.getTrip(departureId);
  }

  @Post('demo/sail')
  demoSail(@Body() body: { departureId: string; speed?: number; action?: string }) {
    return this.svc.startSail({ departureId: body.departureId, speed: body.speed, action: body.action });
  }

  @Post('demo/trigger-arrival-calls')
  async demoTriggerArrivalCalls(@Body() body: { departureId: string; stopId?: string }) {
    const r = await this.svc.startArrivalCampaign(body.departureId, body.stopId, 'MANUAL');
    return { campaignId: r.campaignId, providerMode: r.providerMode, status: r.status };
  }

  @Post('admin/departures/:departureId/weather-cancellation-calls')
  async triggerWeatherCancellationCalls(
    @Param('departureId') departureId: string,
    @Body() body: { reason?: string },
  ) {
    return this.svc.startWeatherCancellationCampaign(
      departureId,
      body.reason ?? 'Unclear and unsafe weather conditions',
    );
  }

  @Get('admin/voice-campaigns')
  voiceCampaigns() {
    return this.svc.getVoiceCampaigns();
  }

  @Get('admin/voice-campaigns/:campaignId')
  voiceCampaignDetail(@Param('campaignId') campaignId: string) {
    return this.svc.getVoiceCampaignDetail(campaignId);
  }

  @Post('admin/voice-campaigns/:campaignId/retry-failed')
  retryFailedCampaign(@Param('campaignId') campaignId: string) {
    return this.svc.retryFailedCampaign(campaignId);
  }

  @Get('guide/departures/:departureId/call-responses')
  guideCallResponses(@Param('departureId') departureId: string) {
    return this.svc.getGuideCallResponses(departureId);
  }

  @Get('guide/departures/:departureId/alerts-summary')
  guideAlertsSummary(@Param('departureId') departureId: string) {
    return this.svc.getGuideAlertsSummary(departureId);
  }

  @Post('guide/departures/:departureId/wait-grace')
  waitGrace(
    @Param('departureId') departureId: string,
    @Body() body: { stopId: string; graceMinutes: number },
  ) {
    return this.svc.waitGrace(departureId, body.stopId, body.graceMinutes);
  }

  @Post('voice/calls/:callId/respond')
  respondToCall(
    @Param('callId') callId: string,
    @Body() body: { token?: string; response: 'COMING' | 'NEED_MORE_TIME' },
  ) {
    return this.svc.respondToCall({ callId, token: body.token ?? '', response: body.response });
  }

  @Post('webhooks/voice/status')
  voiceStatusWebhook(
    @Body() body: { providerCallId: string; status: string; signature?: string; durationSeconds?: number },
  ) {
    return this.svc.handleVoiceStatusWebhook(body);
  }

  @Post('webhooks/voice/dtmf')
  voiceDtmfWebhook(@Body() body: { providerCallId: string; digits: string; signature?: string }) {
    return this.svc.handleVoiceDtmfWebhook(body);
  }

  @Post('demo/advance-clock')
  advanceClock(@Body() body: { minutes?: number }) {
    return this.svc.advanceDemoClockAndScan(Number(body?.minutes ?? 25));
  }

  @Get('admin/alerts')
  alerts() {
    return this.svc.listAdminAlerts();
  }

  @Get('admin/audit-logs')
  auditLogs() {
    return this.svc.listAuditLogs();
  }
}
