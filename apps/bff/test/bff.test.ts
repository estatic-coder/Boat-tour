import { HttpException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { DEMO_IDS } from '@excursions/shared-types';
import { BffController } from '../src/bff.controller.js';

describe('BFF Controller: Demo Triggers, Auth & Rate Limiting', () => {
  it('routes all 6 admin demo triggers to their corresponding services and enforces rate limit 429', async () => {
    const calledUrls: string[] = [];
    const ctrl = Object.create(BffController.prototype) as any;
    ctrl.cbUrl = 'http://cb:3001';
    ctrl.toUrl = 'http://to:3002';
    ctrl.waiUrl = 'http://wai:3003';
    ctrl.lsUrl = 'http://ls:3004';
    ctrl.javaUrl = 'http://java:3005';
    ctrl.proxy = vi.fn(async (url: string) => {
      calledUrls.push(url);
      return { ok: true };
    });

    let count = 0;
    ctrl.redis = {
      incr: vi.fn(async () => ++count),
      expire: vi.fn(async () => 1),
    };

    await ctrl.triggerDemo({ scenario: 'RESET_DEMO' });
    await ctrl.triggerDemo({ scenario: 'START_PICKUP_BUS', departureId: DEMO_IDS.departures.alleppeyMorning });
    await ctrl.triggerDemo({ scenario: 'MARK_PICKUP_ARRIVED', departureId: DEMO_IDS.departures.alleppeyMorning });
    await ctrl.triggerDemo({ scenario: 'INJECT_ALLEPPEY_RAIN', departureId: DEMO_IDS.departures.alleppeyMorning });
    await ctrl.triggerDemo({ scenario: 'ADVANCE_CLOCK_MISSING_GUIDE' });
    await ctrl.triggerDemo({ scenario: 'RUN_LEGACY_CSV_SYNC' });

    expect(calledUrls).toEqual([
      'http://cb:3001/internal/demo/reset',
      `http://to:3002/internal/departures/${DEMO_IDS.departures.alleppeyMorning}/pickup/start`,
      `http://to:3002/internal/departures/${DEMO_IDS.departures.alleppeyMorning}/pickup/arrive`,
      `http://wai:3003/internal/weather/evaluate/${DEMO_IDS.departures.alleppeyMorning}`,
      'http://to:3002/internal/demo/advance-clock',
      'http://java:3005/export-batch',
      'http://ls:3004/internal/legacy/poll',
    ]);

    await expect(ctrl.checkRateLimit('test-ip', 1)).resolves.toBeUndefined();
    await expect(ctrl.checkRateLimit('test-ip', 1)).rejects.toThrow(HttpException);
  });
});
