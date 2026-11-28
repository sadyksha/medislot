import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { ClinicStatus } from '../../../database/enums';

export class UpdateClinicStatusDto {
  @ApiProperty({ enum: ClinicStatus, example: ClinicStatus.ACTIVE })
  @IsEnum(ClinicStatus)
  status!: ClinicStatus;
}
