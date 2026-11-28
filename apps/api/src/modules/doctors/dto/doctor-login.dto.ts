import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, MaxLength, MinLength } from 'class-validator';

const trimLower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

export class CreateDoctorLoginDto {
  @ApiProperty({ example: 'dr.asha@clinic.com', description: 'Login email. Must not be used by anyone else.' })
  @Transform(trimLower)
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiProperty({
    description: 'Initial password. The admin gives it to the doctor, who should change it after the first sign-in.',
    minLength: 10,
  })
  // bcrypt only uses the first 72 bytes, so longer passwords are refused rather than silently cut.
  @MinLength(10)
  @MaxLength(72)
  password!: string;
}

export class ResetDoctorPasswordDto {
  @ApiProperty({ minLength: 10 })
  @MinLength(10)
  @MaxLength(72)
  password!: string;
}

export class SetDoctorLoginActiveDto {
  @ApiProperty({ description: 'false disables the login and signs the doctor out everywhere' })
  @IsBoolean()
  isActive!: boolean;
}
