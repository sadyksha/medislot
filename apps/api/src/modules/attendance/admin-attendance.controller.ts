import { Body, Controller, Get, HttpCode, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles, RolesGuard, TenantGuard } from '../../common/auth';
import { UserRole } from '../../database/enums';
import { AttendanceService } from './attendance.service';
import { ListAttendanceQueryDto, OverrideAttendanceDto } from './dto/attendance.dto';

@ApiTags('Attendance')
@ApiBearerAuth()
@Controller('admin/attendance')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(UserRole.CLINIC_ADMIN)
export class AdminAttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Get()
  @ApiOperation({ summary: 'Attendance monitoring: every doctor, every day in the range' })
  list(@Query() query: ListAttendanceQueryDto, @CurrentUser() user: AuthUser) {
    return this.attendanceService.list(user.clinicId!, query);
  }

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Correct a day’s attendance. A reason is required, and the change is audited.' })
  override(@Body() dto: OverrideAttendanceDto, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.attendanceService.override(user.clinicId!, dto, user, req.ip ?? null);
  }
}
