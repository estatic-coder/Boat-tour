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
