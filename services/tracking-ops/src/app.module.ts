import { Module } from '@nestjs/common';
import { TrackingOpsController } from './tracking-ops.controller.js';
import { TrackingOpsService } from './tracking-ops.service.js';

@Module({
  controllers: [TrackingOpsController],
  providers: [TrackingOpsService],
})
export class AppModule {}
