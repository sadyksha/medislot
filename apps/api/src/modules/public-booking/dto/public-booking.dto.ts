import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const CLOCK_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
export const PHONE_PATTERN = /^\+?[0-9\s\-().]{7,25}$/;

export class DoctorsQueryDto {
  @ApiPropertyOptional({ description: 'Filter by doctor name or specialty (case-insensitive)' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class SlotsQueryDto {
  @ApiProperty({ description: 'Doctor UUID from GET /public/:slug/doctors' })
  @IsUUID()
  doctorId!: string;

  @ApiProperty({ example: '2026-12-01', description: 'Clinic-local date (YYYY-MM-DD)' })
  @Matches(ISO_DATE_PATTERN, { message: 'date must be in YYYY-MM-DD format' })
  date!: string;
}

export class PatientDetailsDto {
  @ApiProperty({ example: 'Asha Gurung' })
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  fullName!: string;

  @ApiProperty({ example: '+977 9800000000' })
  @Matches(PHONE_PATTERN, { message: 'phone must be a valid phone number' })
  phone!: string;

  // Required. Patients use this address to find their bookings later, with an emailed code.
  @ApiProperty({ example: 'asha@example.com', description: 'Used to look up bookings with a one-time code' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  @MaxLength(255)
  email!: string;
}

export class CreatePublicBookingDto {
  @ApiProperty({ description: 'Doctor UUID' })
  @IsUUID()
  doctorId!: string;

  @ApiProperty({ example: '2026-12-01', description: 'Clinic-local date (YYYY-MM-DD)' })
  @Matches(ISO_DATE_PATTERN, { message: 'date must be in YYYY-MM-DD format' })
  date!: string;

  @ApiProperty({ example: '09:30', description: 'Slot start, clinic-local (HH:mm)' })
  @Matches(CLOCK_PATTERN, { message: 'startTime must be in HH:mm format' })
  startTime!: string;

  @ApiProperty({ type: PatientDetailsDto })
  @ValidateNested()
  @Type(() => PatientDetailsDto)
  patient!: PatientDetailsDto;

  @ApiPropertyOptional({ example: 'Follow-up for blood pressure' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  visitNotes?: string;

  @ApiProperty({
    example: 'b3f1c9e2-7c1a-4d6e-9d0a-2f5e8a1b7c11',
    description:
      'Client-generated key (UUID recommended). Retrying the same request with the same key returns the original booking instead of creating a duplicate.',
  })
  @IsString()
  @Length(8, 64)
  idempotencyKey!: string;
}

export class PublicCancelBookingDto {
  @ApiPropertyOptional({ example: 'Schedule conflict' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}

export class PublicRescheduleBookingDto {
  @ApiProperty({ example: '2026-12-05', description: 'New clinic-local date (YYYY-MM-DD)' })
  @Matches(ISO_DATE_PATTERN, { message: 'date must be in YYYY-MM-DD format' })
  date!: string;

  @ApiProperty({ example: '10:30', description: 'New slot start, clinic-local (HH:mm)' })
  @Matches(CLOCK_PATTERN, { message: 'startTime must be in HH:mm format' })
  startTime!: string;
}
