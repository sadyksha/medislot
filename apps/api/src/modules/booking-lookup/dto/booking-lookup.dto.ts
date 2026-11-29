import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, Matches, MaxLength } from 'class-validator';

/** Emails are compared in lowercase everywhere, so normalise at the boundary. */
const normaliseEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class LookupRequestDto {
  @ApiProperty({ example: 'asha@example.com', description: 'The email the booking was made with' })
  @Transform(normaliseEmail)
  @IsEmail()
  @MaxLength(255)
  email!: string;
}

export class LookupVerifyDto extends LookupRequestDto {
  @ApiProperty({ example: '482913', description: '6-digit code from the email' })
  @Matches(/^\d{6}$/, { message: 'code must be 6 digits' })
  code!: string;
}
