import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog, Department, Doctor } from '../../database/entities';
import { DepartmentsController } from './departments.controller';
import { DepartmentsService } from './departments.service';

/** Departments (owner: Urja). */
@Module({
  imports: [TypeOrmModule.forFeature([Department, Doctor, AuditLog])],
  controllers: [DepartmentsController],
  providers: [DepartmentsService],
  exports: [DepartmentsService],
})
export class DepartmentsModule {}
