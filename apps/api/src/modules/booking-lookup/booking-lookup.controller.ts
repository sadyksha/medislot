import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { LookupRequestDto, LookupVerifyDto } from './dto/booking-lookup.dto';
import { BookingLookupService } from './booking-lookup.service';

@ApiTags('Public Booking')
@Controller('public/:slug/lookup')
export class BookingLookupController {
  constructor(private readonly lookupService: BookingLookupService) {}

  @Post('request-code')
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiParam({ name: 'slug', example: 'city-clinic' })
  @ApiOperation({
    summary: 'Email a one-time code to see bookings',
    description: 'Always returns the same response, so it does not reveal whether the email has bookings.',
  })
  async requestCode(@Param('slug') slug: string, @Body() dto: LookupRequestDto) {
    await this.lookupService.requestCode(slug, dto.email);
    return {
      message: 'If this email has bookings with the clinic, a code has been sent. It expires in 10 minutes.',
    };
  }

  @Post('verify-code')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiParam({ name: 'slug', example: 'city-clinic' })
  @ApiOperation({ summary: 'Check the code and list the patient’s bookings' })
  verifyCode(@Param('slug') slug: string, @Body() dto: LookupVerifyDto) {
    return this.lookupService.verifyCode(slug, dto.email, dto.code);
  }
}
