import { Module } from '@nestjs/common';
import { CatalogBookingController } from './catalog-booking.controller.js';
import { CatalogBookingService } from './catalog-booking.service.js';

@Module({
  controllers: [CatalogBookingController],
  providers: [CatalogBookingService],
})
export class AppModule {}
