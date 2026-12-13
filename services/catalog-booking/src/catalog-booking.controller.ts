import { BadRequestException, Body, Controller, Delete, Get, Header, Headers, Param, Post, Put, Query, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
import { CatalogBookingService } from './catalog-booking.service.js';

const LoginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });
const BookingSchema = z.object({
  userId: z.string().uuid(),
  departureId: z.string().uuid(),
  seats: z.number().int().min(1).max(8),
  paymentMethod: z.enum(['MOCK_UPI', 'MOCK_CARD']),
  simulatePaymentFailure: z.boolean().optional(),
  phoneE164: z.string().regex(/^\+[1-9]\d{7,14}$/).optional(),
  preferredLanguage: z.enum(['en', 'ml', 'hi', 'fr']).optional(),
  voiceCallConsent: z.boolean().optional(),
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

  @Get('tickets/public-key')
  publicKey() {
    return this.svc.getPublicKey();
  }

  @Get('guide/offline-bundle')
  offlineBundle(
    @Query('userId') userId: string,
    @Query('role') role: string,
    @Query('guideId') guideId?: string,
    @Query('departureId') departureId?: string,
  ) {
    return this.svc.getOfflineBundle({ userId: userId ?? '', role: role ?? '', guideId, departureId });
  }

  @Get('users/:userId/voice-preferences')
  getVoicePreferences(@Param('userId') userId: string) {
    return this.svc.getUserVoicePreferences(userId);
  }

  @Put('users/:userId/voice-consent')
  putVoiceConsent(
    @Param('userId') userId: string,
    @Body() body: { voiceCallConsent: boolean; phoneE164?: string | null; preferredLanguage?: string },
  ) {
    return this.svc.upsertUserVoicePreference({ userId, ...body });
  }

  @Post('waitlist')
  joinWaitlist(@Body() body: { userId?: string; departureId: string; seats: number }) {
    return this.svc.joinWaitlist({ userId: body.userId ?? '', departureId: body.departureId, seats: body.seats });
  }

  @Delete('waitlist/:entryId')
  leaveWaitlist(@Param('entryId') entryId: string, @Query('userId') userId: string, @Query('role') role: string) {
    return this.svc.leaveWaitlist({ entryId, userId: userId ?? '', role: role ?? '' });
  }

  @Get('waitlist/offers')
  listWaitlistOffers(@Query('userId') userId: string) {
    return this.svc.listMyWaitlistOffers(userId ?? '');
  }

  @Post('waitlist/offers/:offerId/accept')
  acceptOffer(
    @Param('offerId') offerId: string,
    @Body() body: { userId?: string; role?: string },
    @Headers('idempotency-key') idempotencyKey: string,
  ) {
    return this.svc.acceptWaitlistOffer({ offerId, userId: body.userId ?? '', role: body.role ?? '', idempotencyKey });
  }

  @Post('waitlist/offers/:offerId/decline')
  declineOffer(@Param('offerId') offerId: string, @Body() body: { userId?: string; role?: string }) {
    return this.svc.declineWaitlistOffer({ offerId, userId: body.userId ?? '', role: body.role ?? '' });
  }

  @Get('admin/recovery-metrics')
  recoveryMetrics() {
    return this.svc.getRecoveryMetrics();
  }

  @Get('admin/departures/:departureId/guide-replacements')
  guideReplacements(@Param('departureId') departureId: string) {
    return this.svc.listGuideReplacements(departureId);
  }

  @Post('admin/departures/:departureId/guide-replacements/:recommendationId/approve')
  approveGuideReplacement(
    @Param('departureId') departureId: string,
    @Param('recommendationId') recommendationId: string,
    @Body() body: { actorId?: string; role?: string },
  ) {
    return this.svc.approveGuideReplacement({
      departureId,
      recommendationId,
      actorId: body.actorId ?? '',
      role: body.role ?? '',
    });
  }
}
