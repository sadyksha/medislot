import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ScheduleOverrideType } from '../../../database/enums';

/** "HH:mm" in 24-hour time. */
export const CLOCK_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
export const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class WeeklyIntervalDto {
  @ApiProperty({ minimum: 0, maximum: 6, description: '0 = Sunday ... 6 = Saturday' })
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek!: number;

  @ApiProperty({ example: '09:00' })
  @Matches(CLOCK_PATTERN, { message: 'startTime must be HH:mm' })
  startTime!: string;

  @ApiProperty({ example: '13:00' })
  @Matches(CLOCK_PATTERN, { message: 'endTime must be HH:mm' })
  endTime!: string;

  @ApiPropertyOptional({ example: 30, description: 'Overrides the doctor default for this interval' })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(120)
  slotDurationMinutes?: number | null;
}

export class ReplaceWeeklyScheduleDto {
  @ApiProperty({ type: [WeeklyIntervalDto], description: 'Full replacement. Days not listed are off.' })
  @IsArray()
  @ArrayMaxSize(42)
  @ValidateNested({ each: true })
  @Type(() => WeeklyIntervalDto)
  intervals!: WeeklyIntervalDto[];

  @ApiPropertyOptional({
    description:
      'Set true after the admin has reviewed bookings that fall outside the new hours. Bookings are never cancelled automatically.',
  })
  @IsOptional()
  @IsBoolean()
  confirmConflicts?: boolean;
}

export class CreateDateOverrideDto {
  @ApiProperty({ example: '2026-12-25' })
  @Matches(ISO_DATE_PATTERN, { message: 'overrideDate must be YYYY-MM-DD' })
  overrideDate!: string;

  @ApiProperty({ enum: ScheduleOverrideType })
  @IsEnum(ScheduleOverrideType)
  type!: ScheduleOverrideType;

  @ApiPropertyOptional({ example: '09:00', description: 'Required for custom_hours and blocked_slot' })
  @IsOptional()
  @Matches(CLOCK_PATTERN, { message: 'startTime must be HH:mm' })
  startTime?: string | null;

  @ApiPropertyOptional({ example: '11:00', description: 'Required for custom_hours and blocked_slot' })
  @IsOptional()
  @Matches(CLOCK_PATTERN, { message: 'endTime must be HH:mm' })
  endTime?: string | null;

  @ApiPropertyOptional({ example: 'Conference' })
  @IsOptional()
  @MaxLength(255)
  reason?: string | null;

  @ApiPropertyOptional({ description: 'Set true after reviewing overlapping bookings' })
  @IsOptional()
  @IsBoolean()
  confirmConflicts?: boolean;
}

export class ListDateOverridesQueryDto {
  @ApiPropertyOptional({ example: '2026-12-01', description: 'Defaults to today (clinic time)' })
  @IsOptional()
  @Matches(ISO_DATE_PATTERN, { message: 'from must be YYYY-MM-DD' })
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31', description: 'Defaults to 90 days after from' })
  @IsOptional()
  @Matches(ISO_DATE_PATTERN, { message: 'to must be YYYY-MM-DD' })
  to?: string;
}
