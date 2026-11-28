import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsIn, IsNumber, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, Max } from 'class-validator';
import { PaymentMethod, PaymentStatus } from '../../../database/enums';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export class CreateInvoiceDto {
  @ApiProperty({ description: 'Booking to invoice (must not be cancelled or no-show)' })
  @IsUUID()
  bookingId!: string;

  @ApiPropertyOptional({ example: 250, description: 'Extra charges on top of the consultation fee' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999.99)
  additionalCharges?: number;

  @ApiPropertyOptional({ example: 'Dressing change' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  additionalChargesNote?: string;
}

export class MarkInvoicePaidDto {
  @ApiProperty({ enum: PaymentMethod })
  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;
}

export class ListInvoicesQueryDto {
  @ApiPropertyOptional({ enum: PaymentStatus })
  @IsOptional()
  @IsIn(Object.values(PaymentStatus))
  paymentStatus?: PaymentStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  doctorId?: string;

  @ApiPropertyOptional({ example: '2026-11-01', description: 'Clinic-local start date, inclusive' })
  @IsOptional()
  @Matches(ISO_DATE)
  from?: string;

  @ApiPropertyOptional({ example: '2026-11-30', description: 'Clinic-local end date, inclusive' })
  @IsOptional()
  @Matches(ISO_DATE)
  to?: string;
}

export class BillableBookingsQueryDto {
  @ApiPropertyOptional({ example: '2026-11-30', description: 'Clinic-local date. Defaults to today.' })
  @IsOptional()
  @Matches(ISO_DATE)
  date?: string;
}

export class EarningsQueryDto {
  @ApiProperty({ example: '2026-11-01' })
  @Matches(ISO_DATE)
  from!: string;

  @ApiProperty({ example: '2026-11-30' })
  @Matches(ISO_DATE)
  to!: string;
}
