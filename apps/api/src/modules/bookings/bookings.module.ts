import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog, Booking, Clinic, Doctor } from '../../database/entities';
import { SlotsModule } from '../slots/slots.module';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { DoctorBookingsController } from './doctor-bookings.controller';

/**
 * Bookings management for staff: list, status progress, cancel, and reschedule (owner: Urja).
 * Public booking lives in modules/public-booking (Sadiksha). Walk-in creation comes in a later slice.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Booking, Doctor, Clinic, AuditLog]), SlotsModule],
  controllers: [BookingsController, DoctorBookingsController],
  providers: [BookingsService],
  exports: [BookingsService],
})
export class BookingsModule {}
