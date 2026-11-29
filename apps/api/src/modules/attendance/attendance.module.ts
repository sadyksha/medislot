import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Clinic,
  Doctor,
  DoctorAttendance,
  DoctorSchedule,
  DoctorScheduleOverride,
} from '../../database/entities';
import { AdminAttendanceController } from './admin-attendance.controller';
import { AttendanceService } from './attendance.service';
import { DoctorAttendanceController } from './doctor-attendance.controller';

/** Geolocation check-in, check-out, and attendance monitoring (owner: Urja). */
@Module({
  imports: [
    TypeOrmModule.forFeature([Clinic, Doctor, DoctorAttendance, DoctorSchedule, DoctorScheduleOverride]),
  ],
  controllers: [DoctorAttendanceController, AdminAttendanceController],
  providers: [AttendanceService],
  exports: [AttendanceService],
})
export class AttendanceModule {}
