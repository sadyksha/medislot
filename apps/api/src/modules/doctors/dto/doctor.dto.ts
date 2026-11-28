import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateDoctorDto {
  @ApiProperty({ example: 'Dr. Anita Sharma' })
  @IsString()
  @Length(2, 150)
  fullName!: string;

  @ApiProperty({ example: 'General Physician' })
  @IsString()
  @Length(2, 120)
  specialty!: string;

  @ApiPropertyOptional({ description: 'Department UUID, or null for none' })
  @IsOptional()
  @IsUUID()
  departmentId?: string | null;

  @ApiPropertyOptional({ example: 1500, description: 'Consultation fee in the clinic currency' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999.99)
  consultationFee?: number;

  @ApiPropertyOptional({ example: 'MBBS, MD (Internal Medicine)' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  education?: string | null;

  @ApiPropertyOptional({ example: 12 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(80)
  experienceYears?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  bio?: string | null;

  @ApiPropertyOptional({ example: 30, description: 'Default appointment length (5 to 120, multiple of 5)' })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(120)
  slotDurationMinutes?: number;
}

export class UpdateDoctorDto extends PartialType(CreateDoctorDto) {
  @ApiPropertyOptional({ description: 'Hide or show the doctor on public booking' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListDoctorsQueryDto {
  @ApiPropertyOptional({ description: 'Search by name or specialty' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional({ enum: ['active', 'inactive', 'all'], default: 'all' })
  @IsOptional()
  @IsIn(['active', 'inactive', 'all'])
  status?: 'active' | 'inactive' | 'all';
}
