import {
  Body,
  Controller,
  Get,
  Ip,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import {
  CreatePublicBookingDto,
  DoctorsQueryDto,
  PublicCancelBookingDto,
  PublicRescheduleBookingDto,
  SlotsQueryDto,
} from './dto/public-booking.dto';
import { PublicBookingService } from './public-booking.service';

@ApiTags('Public Booking')
@Controller('public/:slug')
@Throttle({ default: { limit: 120, ttl: 60_000 } })
export class PublicBookingController {
  constructor(private readonly publicBookingService: PublicBookingService) {}

  @Get('info')
  @ApiOperation({ summary: 'Clinic profile and branding for the public booking page' })
  @ApiParam({ name: 'slug', example: 'city-clinic' })
  getInfo(@Param('slug') slug: string) {
    return this.publicBookingService.getClinicInfo(slug);
  }

  @Get('doctors')
  @ApiOperation({ summary: 'List active doctors (optional name or specialty search)' })
  @ApiParam({ name: 'slug', example: 'city-clinic' })
  listDoctors(@Param('slug') slug: string, @Query() query: DoctorsQueryDto) {
    return this.publicBookingService.listDoctors(slug, query);
  }

  @Get('slots')
  @ApiOperation({
    summary: 'Available start times for one doctor on one date (clinic-local)',
    description:
      'Respects clinic working days, weekly schedules, date overrides, existing bookings, and the clinic timezone. Past times today are excluded.',
  })
  @ApiParam({ name: 'slug', example: 'city-clinic' })
  getSlots(@Param('slug') slug: string, @Query() query: SlotsQueryDto) {
    return this.publicBookingService.getSlots(slug, query);
  }

  @Post('bookings')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Book a slot. Retries with the same idempotencyKey return the original booking.',
  })
  @ApiParam({ name: 'slug', example: 'city-clinic' })
  async createBooking(
    @Param('slug') slug: string,
    @Body() dto: CreatePublicBookingDto,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const booking = await this.publicBookingService.createBooking(slug, dto, ip ?? null);
    res.status(booking.replayed ? 200 : 201);
    return booking;
  }

  @Get('bookings/:reference')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Look up a booking by its reference code' })
  @ApiParam({ name: 'slug', example: 'city-clinic' })
  @ApiParam({ name: 'reference', example: 'MS-2026-ABCDE' })
  getBooking(@Param('slug') slug: string, @Param('reference') reference: string) {
    return this.publicBookingService.getBookingByReference(slug, reference);
  }

  @Post('bookings/:reference/cancel')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Cancel a confirmed booking using its reference code' })
  @ApiParam({ name: 'slug', example: 'city-clinic' })
  @ApiParam({ name: 'reference', example: 'MS-2026-ABCDE' })
  cancelBooking(
    @Param('slug') slug: string,
    @Param('reference') reference: string,
    @Body() dto: PublicCancelBookingDto,
    @Ip() ip: string,
  ) {
    return this.publicBookingService.cancelBookingByReference(slug, reference, dto, ip ?? null);
  }

  @Post('bookings/:reference/reschedule')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Reschedule a confirmed booking to another open slot using its reference code' })
  @ApiParam({ name: 'slug', example: 'city-clinic' })
  @ApiParam({ name: 'reference', example: 'MS-2026-ABCDE' })
  rescheduleBooking(
    @Param('slug') slug: string,
    @Param('reference') reference: string,
    @Body() dto: PublicRescheduleBookingDto,
    @Ip() ip: string,
  ) {
    return this.publicBookingService.rescheduleBookingByReference(slug, reference, dto, ip ?? null);
  }
}
