import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog, Booking, Clinic, Department, Doctor } from '../../database/entities';
import { DoctorsController } from './doctors.controller';
import { DoctorsService } from './doctors.service';

/** Doctor profiles (owner: Urja). */
@Module({
  imports: [TypeOrmModule.forFeature([Doctor, Department, Booking, Clinic, AuditLog])],
  controllers: [DoctorsController],
  providers: [DoctorsService],
  exports: [DoctorsService],
})
export class DoctorsModule {}
