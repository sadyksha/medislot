import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class UpdateDoctorProfileDto {
  @ApiPropertyOptional({ example: 'MBBS, MD (Cardiology)' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  education?: string | null;

  @ApiPropertyOptional({ example: 10, minimum: 0, maximum: 70 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(70)
  experienceYears?: number | null;

  @ApiPropertyOptional({ example: 'Specializes in preventive cardiology and hypertension.' })
  @IsOptional()
  @IsString()
  @MaxLength(1500)
  bio?: string | null;
}
