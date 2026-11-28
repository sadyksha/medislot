import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { AttendanceStatus } from '../../../database/enums';
import { ISO_DATE_PATTERN } from '../../public-booking/dto/public-booking.dto';

/** Browser geolocation at check-in or check-out. Only sent when the doctor presses the button. */
export class GeoPointDto {
  @ApiProperty({ example: 27.7172, description: 'Latitude from the browser (degrees)' })
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat!: number;

  @ApiProperty({ example: 85.324, description: 'Longitude from the browser (degrees)' })
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng!: number;
}

export class ListAttendanceQueryDto {
  @ApiPropertyOptional({ example: '2026-11-28', description: 'One clinic-local day. Defaults to today.' })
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
}

export class DoctorHistoryQueryDto {
  @ApiProperty({ example: '2026-11-01' })
  @Matches(ISO_DATE_PATTERN, { message: 'from must be in YYYY-MM-DD format' })
  from!: string;

  @ApiProperty({ example: '2026-11-30' })
  @Matches(ISO_DATE_PATTERN, { message: 'to must be in YYYY-MM-DD format' })
  to!: string;
}

/** Manual correction by the clinic admin. A reason is always required, so every change can be explained. */
export class OverrideAttendanceDto {
  @ApiProperty()
  @IsUUID()
  doctorId!: string;

  @ApiProperty({ example: '2026-11-25' })
  @Matches(ISO_DATE_PATTERN, { message: 'date must be in YYYY-MM-DD format' })
  date!: string;

  @ApiProperty({ enum: AttendanceStatus })
  @IsEnum(AttendanceStatus)
  status!: AttendanceStatus;

  @ApiProperty({ example: 'Checked in on the paper register, phone was not working' })
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  reason!: string;
}
