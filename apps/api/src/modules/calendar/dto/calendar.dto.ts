import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID, Matches } from 'class-validator';
import { ISO_DATE_PATTERN } from '../../public-booking/dto/public-booking.dto';

export class CalendarQueryDto {
  @ApiPropertyOptional({ example: '2026-12-01', description: 'Clinic-local day. Defaults to today.' })
  @IsOptional()
  @Matches(ISO_DATE_PATTERN, { message: 'date must be in YYYY-MM-DD format' })
  date?: string;
}

export class CalendarRangeQueryDto {
  @ApiProperty({ example: '2026-11-01', description: 'Start date (YYYY-MM-DD, inclusive)' })
  @Matches(ISO_DATE_PATTERN, { message: 'from must be in YYYY-MM-DD format' })
  from!: string;

  @ApiProperty({ example: '2026-12-06', description: 'End date (YYYY-MM-DD, inclusive, max 45 days)' })
  @Matches(ISO_DATE_PATTERN, { message: 'to must be in YYYY-MM-DD format' })
  to!: string;

  @ApiPropertyOptional({ description: 'Optional doctor ID to filter bookings' })
  @IsOptional()
  @IsUUID()
  doctorId?: string;
}
