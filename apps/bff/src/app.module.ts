import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { BffController } from './bff.controller.js';
import { RolesGuard } from './auth.js';

@Module({
  controllers: [BffController],
  providers: [RolesGuard],
})
export class AppModule {}
