import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles, RolesGuard, TenantGuard } from '../../common/auth';
import { UserRole } from '../../database/enums';
import {
  CreateDoctorLoginDto,
  ResetDoctorPasswordDto,
  SetDoctorLoginActiveDto,
} from './dto/doctor-login.dto';
import { DoctorLoginService } from './doctor-login.service';

@ApiTags('Doctors')
@ApiBearerAuth()
@Controller('admin/doctors/:id/login')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(UserRole.CLINIC_ADMIN)
export class DoctorLoginController {
  constructor(private readonly doctorLoginService: DoctorLoginService) {}

  @Get()
  @ApiOperation({ summary: 'Get the portal login status for a doctor' })
  get(@Param('id', new ParseUUIDPipe()) id: string, @CurrentUser() user: AuthUser) {
    return this.doctorLoginService.get(user.clinicId!, id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a portal login for a doctor with an initial password' })
  create(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateDoctorLoginDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.doctorLoginService.create(user.clinicId!, id, dto, user, req.ip ?? null);
  }

  @Patch('password')
  @ApiOperation({ summary: 'Reset a doctor’s password and sign them out everywhere' })
  resetPassword(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ResetDoctorPasswordDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.doctorLoginService.resetPassword(user.clinicId!, id, dto, user, req.ip ?? null);
  }

  @Patch('status')
  @ApiOperation({ summary: 'Enable or disable a doctor’s portal login' })
  setActive(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SetDoctorLoginActiveDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.doctorLoginService.setActive(user.clinicId!, id, dto.isActive, user, req.ip ?? null);
  }
}
