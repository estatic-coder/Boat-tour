import { Module } from '@nestjs/common';
import { LegacySyncController } from './legacy-sync.controller.js';
import { LegacySyncService } from './legacy-sync.service.js';

@Module({
  controllers: [LegacySyncController],
  providers: [LegacySyncService],
})
export class AppModule {}
