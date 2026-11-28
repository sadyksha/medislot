import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class RefreshTokenDto {
  @ApiProperty({ description: 'Opaque refresh token returned from login or previous refresh' })
  @IsString()
  @MinLength(16)
  refreshToken!: string;
}
