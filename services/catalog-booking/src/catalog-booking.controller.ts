import { BadRequestException, Body, Controller, Get, Header, Headers, Param, Post, Put, Query, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
import { CatalogBookingService } from './catalog-booking.service.js';

const LoginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });
const BookingSchema = z.object({
  userId: z.string().uuid(),
  departureId: z.string().uuid(),
  seats: z.number().int().min(1).max(8),
  paymentMethod: z.enum(['MOCK_UPI', 'MOCK_CARD']),
  simulatePaymentFailure: z.boolean().optional(),
});
const RebookRefundSchema = z.object({
  userId: z.string().uuid(),
  role: z.string(),
  choice: z.enum(['REBOOK', 'REFUND']),
  targetDepartureId: z.string().uuid().optional(),
});

@Controller('internal')
export class CatalogBookingController {
  constructor(private readonly svc: CatalogBookingService) {}

  @Get('metrics')
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  metrics() {
    return this.svc.metricsText();
  }

  @Get('health')
  health() {
    return this.svc.health();
  }

  @Post('demo/reset')
  resetDemo() {
    return this.svc.resetDemo();
  }

  @Post('auth/verify')
  async verifyAuth(@Body() body: unknown) {
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const user = await this.svc.authenticateUser(parsed.data.email, parsed.data.password);
    if (!user) throw new UnauthorizedException('Invalid credentials');
    return user;
  }

  @Get('tours')
  listTours(
    @Query('sameDay') sameDay?: string,
    @Query('language') language?: string,
    @Query('category') category?: string,
    @Query('q') q?: string,
  ) {
    return this.svc.listTours({
      sameDay: sameDay === 'true',
      language: language || undefined,
      category: category || undefined,
      q: q || undefined,
    });
  }

  @Get('tours/:tourId')
  getTourDetail(@Param('tourId') tourId: string) {
    return this.svc.getTourDetail(tourId);
  }

  @Get('bookings')
  listBookings(@Query('userId') userId: string, @Query('role') role: string) {
    return this.svc.listBookings(userId, role);
  }

  @Post('bookings')
  createBooking(@Body() body: unknown, @Headers('idempotency-key') idempotencyKey: string) {
    const parsed = BookingSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.svc.createBooking({ ...parsed.data, idempotencyKey });
  }

  @Get('bookings/:bookingId/alternatives')
  findAlternatives(@Param('bookingId') bookingId: string) {
    return this.svc.findAlternatives(bookingId);
  }

  @Post('bookings/:bookingId/rebook-or-refund')
  rebookOrRefund(
    @Param('bookingId') bookingId: string,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey: string,
  ) {
    const parsed = RebookRefundSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.svc.rebookOrRefund({ bookingId, ...parsed.data, idempotencyKey });
  }

  @Post('bookings/:bookingId/weather-guard')
  setWeatherGuard(
    @Param('bookingId') bookingId: string,
    @Body() body: { userId?: string; role?: string; fallback: 'RESCHEDULE' | 'REFUND'; preferredDepartureId?: string },
  ) {
    return this.svc.setWeatherGuardPreference({
      bookingId,
      userId: body.userId ?? '',
      role: body.role ?? '',
      fallback: body.fallback,
      preferredDepartureId: body.preferredDepartureId,
    });
  }

  @Put('bookings/:bookingId/weather-guard')
  upsertWeatherGuard(
    @Param('bookingId') bookingId: string,
    @Body() body: { userId?: string; role?: string; fallback: 'RESCHEDULE' | 'REFUND'; preferredDepartureId?: string },
  ) {
    return this.svc.setWeatherGuardPreference({
      bookingId,
      userId: body.userId ?? '',
      role: body.role ?? '',
      fallback: body.fallback,
      preferredDepartureId: body.preferredDepartureId,
    });
  }

  @Post('bookings/:bookingId/share-link')
  createShareLink(
    @Param('bookingId') bookingId: string,
    @Body() body: { userId?: string; role?: string; expiresInMinutes?: number },
  ) {
    return this.svc.createShareLink({
      bookingId,
      userId: body.userId ?? '',
      role: body.role ?? '',
      expiresInMinutes: body.expiresInMinutes,
    });
  }

  @Get('share/:token')
  shareStatus(@Param('token') token: string) {
    return this.svc.getShareStatus(token);
  }
}
