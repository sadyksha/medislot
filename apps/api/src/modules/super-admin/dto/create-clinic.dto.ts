import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayNotEmpty,
  IsArray,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { ClinicStatus } from '../../../database/enums';
import { IsTimezone } from '../../../common/validators/is-iana-timezone';

export class CreateClinicDto {
  @ApiProperty({ example: 'CarePlus Clinic' })
  @IsString()
  @MinLength(2)
  name!: string;

  @ApiProperty({ example: 'careplus', description: 'Lowercase URL slug for public booking' })
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'Slug must be lowercase alphanumeric with hyphens only',
  })
  slug!: string;

  @ApiPropertyOptional({ enum: ClinicStatus, default: ClinicStatus.DEMO })
  @IsOptional()
  @IsEnum(ClinicStatus)
  status?: ClinicStatus;

  @ApiPropertyOptional({ example: '45 Lakeside, Pokhara' })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional({ example: '+977-61-520200' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: 'Asia/Kathmandu', default: 'UTC' })
  @IsOptional()
  @IsString()
  @IsTimezone()
  timezone?: string;

  @ApiPropertyOptional({ example: [1, 2, 3, 4, 5], default: [1, 2, 3, 4, 5] })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  workingDays?: number[];

  @ApiPropertyOptional({ example: 'GBP', default: 'GBP' })
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiProperty({ example: 'CarePlus Admin' })
  @IsString()
  @MinLength(2)
  adminName!: string;

  @ApiProperty({ example: 'admin@careplus.com' })
  @IsEmail()
  adminEmail!: string;

  @ApiProperty({ example: 'Admin123!' })
  @IsString()
  @MinLength(8)
  adminPassword!: string;
}
