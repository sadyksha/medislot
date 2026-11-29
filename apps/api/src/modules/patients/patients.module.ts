import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Booking, Patient } from '../../database/entities';
import { PatientsController } from './patients.controller';
import { PatientsService } from './patients.service';

/** Patient directory (owner: Urja). Read-only list and detail for clinic admins. */
@Module({
  imports: [TypeOrmModule.forFeature([Patient, Booking])],
  controllers: [PatientsController],
  providers: [PatientsService],
})
export class PatientsModule {}
