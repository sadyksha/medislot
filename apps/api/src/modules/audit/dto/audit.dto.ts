import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Matches, Max, MaxLength, Min } from 'class-validator';
import { ISO_DATE_PATTERN } from '../../public-booking/dto/public-booking.dto';

/** Action names look like "booking.cancelled" or "doctor.login_created". */
const ACTION_PATTERN = /^[a-z_]+(\.[a-z_]+)*$/;

export class ListAuditQueryDto {
  @ApiPropertyOptional({ example: '2026-11-22', description: 'Clinic-local start day (inclusive). Defaults to 6 days before "to".' })
  @IsOptional()
  @Matches(ISO_DATE_PATTERN, { message: 'from must be in YYYY-MM-DD format' })
  from?: string;

  @ApiPropertyOptional({ example: '2026-11-28', description: 'Clinic-local end day (inclusive). Defaults to today.' })
  @IsOptional()
  @Matches(ISO_DATE_PATTERN, { message: 'to must be in YYYY-MM-DD format' })
  to?: string;

  @ApiPropertyOptional({ example: 'booking.cancelled', description: 'Exact action name' })
  @IsOptional()
  @MaxLength(100)
  @Matches(ACTION_PATTERN, { message: 'action must be a lowercase action name such as booking.cancelled' })
  action?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 25, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
