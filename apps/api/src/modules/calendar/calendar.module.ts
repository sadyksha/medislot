import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Booking, Clinic, Doctor } from '../../database/entities';
import { SlotsModule } from '../slots/slots.module';
import { CalendarController } from './calendar.controller';
import { CalendarService } from './calendar.service';

/** Master calendar (owner: Urja). Read-only. Changes go through the bookings and doctors routes. */
@Module({
  imports: [TypeOrmModule.forFeature([Clinic, Doctor, Booking]), SlotsModule],
  controllers: [CalendarController],
  providers: [CalendarService],
})
export class CalendarModule {}
