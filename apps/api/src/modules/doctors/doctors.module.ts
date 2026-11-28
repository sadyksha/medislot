import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  AuditLog,
  Booking,
  Clinic,
  Department,
  Doctor,
  RefreshToken,
  User,
} from '../../database/entities';
import { DoctorLoginController } from './doctor-login.controller';
import { DoctorLoginService } from './doctor-login.service';
import { DoctorsController } from './doctors.controller';
import { DoctorsService } from './doctors.service';

/** Doctor profiles and their portal logins (owner: Urja). */
@Module({
  imports: [
    TypeOrmModule.forFeature([Doctor, Department, Booking, Clinic, AuditLog, User, RefreshToken]),
  ],
  controllers: [DoctorsController, DoctorLoginController],
  providers: [DoctorsService, DoctorLoginService],
  exports: [DoctorsService],
})
export class DoctorsModule {}
