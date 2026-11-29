import { Module } from '@nestjs/common';
import { OtpService } from './otp.service';

/** One-time codes for public patient lookup (owner: Ramu). */
@Module({
  providers: [OtpService],
  exports: [OtpService],
})
export class OtpModule {}
