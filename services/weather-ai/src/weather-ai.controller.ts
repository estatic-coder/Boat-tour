import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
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

@Controller('internal')
export class WeatherAiController {
  constructor(private readonly svc: WeatherAiService) {}

  @Get('health')
  health() {
    return this.svc.health();
  }

  @Post('weather/evaluate/:departureId')
  evaluate(@Param('departureId') departureId: string, @Body() body: unknown) {
    const parsed = EvalBody.parse(body ?? {});
    return this.svc.evaluateDeparture({ departureId, ...parsed });
  }

  @Post('weather/decisions/:decisionId/override')
  override(@Param('decisionId') decisionId: string, @Body() body: unknown) {
    const parsed = OverrideBody.parse(body);
    return this.svc.overrideDecision(decisionId, parsed.action, parsed.reason, parsed.actorId);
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
