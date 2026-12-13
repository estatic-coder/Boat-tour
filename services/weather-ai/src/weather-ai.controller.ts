import { BadRequestException, Body, Controller, Get, Header, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { WeatherAiService } from './weather-ai.service.js';

const EvalBody = z.object({
  injectedFixture: z.enum(['CLEAR_KERALA', 'SEVERE_ALLEPPEY_SQUALL', 'MUNNAR_MIST_MODERATE']).optional(),
  policyAutoCancel: z.boolean().optional(),
});

const OverrideBody = z.object({
  action: z.enum(['APPROVE_CANCEL', 'KEEP_ACTIVE']),
  reason: z.string().min(3),
  actorId: z.string().uuid(),
});

const CancelBody = z.object({
  reason: z.string().min(3).optional(),
  actorId: z.string().uuid().optional(),
});

@Controller('internal')
export class WeatherAiController {
  constructor(private readonly svc: WeatherAiService) {}

  @Get('metrics')
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  metrics() {
    return this.svc.metricsText();
  }

  @Get('health')
  health() {
    return this.svc.health();
  }

  @Post('weather/evaluate/:departureId')
  evaluate(@Param('departureId') departureId: string, @Body() body: unknown) {
    const parsed = EvalBody.safeParse(body ?? {});
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.svc.evaluateDeparture({ departureId, ...parsed.data });
  }

  @Post('weather/decisions/:decisionId/override')
  override(@Param('decisionId') decisionId: string, @Body() body: unknown) {
    const parsed = OverrideBody.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.svc.overrideDecision(decisionId, parsed.data.action, parsed.data.reason, parsed.data.actorId);
  }

  @Post('weather/cancel/:departureId')
  cancelManual(@Param('departureId') departureId: string, @Body() body: unknown) {
    const parsed = CancelBody.safeParse(body ?? {});
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.svc.cancelDepartureManual(
      departureId,
      parsed.data.reason ?? 'Cancelled due to unclear and unsafe weather conditions',
      parsed.data.actorId,
    );
  }

  @Get('departures/:departureId/health')
  departureHealth(@Param('departureId') departureId: string) {
    return this.svc.getDepartureHealth(departureId);
  }

  @Get('decisions/verify-chain')
  verifyChain() {
    return this.svc.verifyDecisionChain();
  }

  @Get('decisions/:decisionId/receipt')
  receipt(
    @Param('decisionId') decisionId: string,
    @Query('userId') userId?: string,
    @Query('role') role?: string,
  ) {
    return this.svc.getDecisionReceipt(decisionId, { userId, role });
  }

  @Post('concierge/query')
  concierge(@Body() body: { query: string; language?: string }) {
    return this.svc.conciergeQuery({ query: body.query ?? '', language: body.language });
  }

  @Get('weather/decisions')
  listDecisions() {
    return this.svc.listDecisions();
  }

  @Get('notifications')
  notifications(@Query('userId') userId: string) {
    return this.svc.listUserNotifications(userId);
  }
}
