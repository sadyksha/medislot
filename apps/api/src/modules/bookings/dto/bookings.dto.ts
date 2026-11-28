import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { BookingStatus } from '../../../database/enums';
import { CLOCK_PATTERN, ISO_DATE_PATTERN } from '../../public-booking/dto/public-booking.dto';

export class ListBookingsQueryDto {
  @ApiPropertyOptional({ example: '2026-12-01', description: 'One clinic-local day. Defaults to today.' })
  @IsOptional()
  @Matches(ISO_DATE_PATTERN, { message: 'date must be in YYYY-MM-DD format' })
  date?: string;

  @ApiPropertyOptional({ description: 'Range start (inclusive). Use with to.' })
  @IsOptional()
  @Matches(ISO_DATE_PATTERN, { message: 'from must be in YYYY-MM-DD format' })
  from?: string;

  @ApiPropertyOptional({ description: 'Range end (inclusive). Use with from.' })
  @IsOptional()
  @Matches(ISO_DATE_PATTERN, { message: 'to must be in YYYY-MM-DD format' })
  to?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  doctorId?: string;

  @ApiPropertyOptional({ enum: BookingStatus })
  @IsOptional()
  @IsEnum(BookingStatus)
  status?: BookingStatus;

  @ApiPropertyOptional({ description: 'Matches patient name, phone, or booking reference' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

/** Staff progress only. Cancel and reschedule have their own routes. */
export class UpdateBookingStatusDto {
  @ApiProperty({
    enum: [BookingStatus.ARRIVED, BookingStatus.IN_SESSION, BookingStatus.COMPLETED, BookingStatus.NO_SHOW],
  })
  @IsIn([BookingStatus.ARRIVED, BookingStatus.IN_SESSION, BookingStatus.COMPLETED, BookingStatus.NO_SHOW])
  status!: BookingStatus;
}

export class CancelBookingDto {
  @ApiPropertyOptional({ example: 'Patient asked to cancel by phone' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}

export class RescheduleBookingDto {
  @ApiProperty({ example: '2026-12-03', description: 'New clinic-local date (YYYY-MM-DD)' })
  @Matches(ISO_DATE_PATTERN, { message: 'date must be in YYYY-MM-DD format' })
  date!: string;

  @ApiProperty({ example: '10:30', description: 'New start time, same doctor' })
  @Matches(CLOCK_PATTERN, { message: 'startTime must be HH:mm' })
  startTime!: string;
}
