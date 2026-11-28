import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Booking, Clinic, Invoice } from '../../database/entities';
import { InvoicesController } from './invoices.controller';
import { InvoicesService } from './invoices.service';

/** Invoicing and daily earnings (owner: Ramu). */
@Module({
  imports: [TypeOrmModule.forFeature([Invoice, Booking, Clinic])],
  controllers: [InvoicesController],
  providers: [InvoicesService],
  exports: [InvoicesService],
})
export class InvoicesModule {}
