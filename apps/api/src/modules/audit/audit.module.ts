import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog, Clinic } from '../../database/entities';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';

/** Activity and audit trail read endpoints (owner: Urja). Writes use the AuditLog entity. */
@Module({
  imports: [TypeOrmModule.forFeature([AuditLog, Clinic])],
  controllers: [AuditController],
  providers: [AuditService],
})
export class AuditModule {}
