import { Body, Controller, Get, HttpCode, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles, RolesGuard, TenantGuard } from '../../common/auth';
import { UserRole } from '../../database/enums';
import { AttendanceService } from './attendance.service';
import { DoctorHistoryQueryDto, GeoPointDto } from './dto/attendance.dto';

/** Doctor Portal attendance. Only a doctor login linked to a doctor profile can use these routes. */
@ApiTags('Doctor Portal')
@ApiBearerAuth()
@Controller('doctor/attendance')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(UserRole.DOCTOR)
export class DoctorAttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Post('check-in')
  @ApiOperation({ summary: 'Check in at the clinic. Refused outside the clinic radius.' })
  checkIn(@Body() point: GeoPointDto, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.attendanceService.checkIn(user, point, req.ip ?? null);
  }

  @Post('check-out')
  @HttpCode(200)
  @ApiOperation({ summary: 'Check out at the clinic. Refused outside the clinic radius.' })
  checkOut(@Body() point: GeoPointDto, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.attendanceService.checkOut(user, point, req.ip ?? null);
  }

  @Get('me')
  @ApiOperation({ summary: 'My attendance history for a date range, including absences' })
  mine(@Query() query: DoctorHistoryQueryDto, @CurrentUser() user: AuthUser) {
    return this.attendanceService.ownHistory(user, query.from, query.to);
  }
}
