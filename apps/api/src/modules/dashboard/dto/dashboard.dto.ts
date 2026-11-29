import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';
import { ISO_DATE_PATTERN } from '../../public-booking/dto/public-booking.dto';

export class DashboardQueryDto {
  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Clinic-local reference date (YYYY-MM-DD). Defaults to today in the clinic timezone.',
  })
  @IsOptional()
  @Matches(ISO_DATE_PATTERN, { message: 'date must be in YYYY-MM-DD format' })
  date?: string;
}

export class DashboardExportQueryDto {
  @ApiPropertyOptional({
    example: '2026-11-25',
    description: 'Range start (inclusive, YYYY-MM-DD). Defaults to 6 days before to.',
  })
  @IsOptional()
  @Matches(ISO_DATE_PATTERN, { message: 'from must be in YYYY-MM-DD format' })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Range end (inclusive, YYYY-MM-DD). Defaults to today in the clinic timezone.',
  })
  @IsOptional()
  @Matches(ISO_DATE_PATTERN, { message: 'to must be in YYYY-MM-DD format' })
  to?: string;
}
