import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles, RolesGuard, TenantGuard } from '../../common/auth';
import { UserRole } from '../../database/enums';
import { CalendarService } from './calendar.service';
import { CalendarQueryDto, CalendarRangeQueryDto } from './dto/calendar.dto';

@ApiTags('Calendar')
@ApiBearerAuth()
@Controller('admin/calendar')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(UserRole.CLINIC_ADMIN)
export class CalendarController {
  constructor(private readonly calendarService: CalendarService) {}

  @Get()
  @ApiOperation({ summary: 'Master calendar: every doctor’s bookings and open times for one day' })
  day(@Query() query: CalendarQueryDto, @CurrentUser() user: AuthUser) {
    return this.calendarService.day(user.clinicId!, query.date);
  }

  @Get('range')
  @ApiOperation({ summary: 'Master calendar range: active bookings across a week or month (max 45 days)' })
  range(@Query() query: CalendarRangeQueryDto, @CurrentUser() user: AuthUser) {
    return this.calendarService.range(user.clinicId!, query.from, query.to, query.doctorId);
  }
}
