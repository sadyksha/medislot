import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles, RolesGuard, TenantGuard } from '../../common/auth';
import { UserRole } from '../../database/enums';
import {
  CreateDateOverrideDto,
  ListDateOverridesQueryDto,
  ReplaceWeeklyScheduleDto,
} from './dto/schedule.dto';
import { SchedulesService } from './schedules.service';

@ApiTags('Doctor schedules')
@ApiBearerAuth()
@Controller('admin/doctors/:doctorId')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(UserRole.CLINIC_ADMIN)
export class SchedulesController {
  constructor(private readonly schedulesService: SchedulesService) {}

  @Get('weekly-schedule')
  @ApiOperation({ summary: 'Get the doctor weekly working intervals' })
  getWeekly(@Param('doctorId', new ParseUUIDPipe()) doctorId: string, @CurrentUser() user: AuthUser) {
    return this.schedulesService.getWeekly(user.clinicId!, doctorId);
  }

  @Put('weekly-schedule')
  @ApiOperation({
    summary: 'Replace the weekly schedule. Returns 409 with overlapping bookings until confirmConflicts is set.',
  })
  replaceWeekly(
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Body() dto: ReplaceWeeklyScheduleDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.schedulesService.replaceWeekly(user.clinicId!, doctorId, dto, user, req.ip);
  }

  @Get('date-overrides')
  @ApiOperation({ summary: 'List day offs, custom hours, and blocked slots for a date range' })
  listOverrides(
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Query() query: ListDateOverridesQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.schedulesService.listOverrides(user.clinicId!, doctorId, query);
  }

  @Post('date-overrides')
  @ApiOperation({
    summary: 'Add a date override. Returns 409 with overlapping bookings until confirmConflicts is set.',
  })
  createOverride(
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Body() dto: CreateDateOverrideDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.schedulesService.createOverride(user.clinicId!, doctorId, dto, user, req.ip);
  }

  @Delete('date-overrides/:overrideId')
  @ApiOperation({ summary: 'Remove a date override (unblock or restore hours)' })
  deleteOverride(
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Param('overrideId', new ParseUUIDPipe()) overrideId: string,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.schedulesService.deleteOverride(user.clinicId!, doctorId, overrideId, user, req.ip);
  }
}
