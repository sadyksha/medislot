import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Booking, Clinic, Patient } from '../../database/entities';
import { MailModule } from '../mail/mail.module';
import { OtpModule } from '../otp/otp.module';
import { BookingLookupController } from './booking-lookup.controller';
import { BookingLookupService } from './booking-lookup.service';

/** Public "find my booking" with an emailed one-time code (owner: Ramu). */
@Module({
  imports: [TypeOrmModule.forFeature([Clinic, Patient, Booking]), OtpModule, MailModule],
  controllers: [BookingLookupController],
  providers: [BookingLookupService],
})
export class BookingLookupModule {}
