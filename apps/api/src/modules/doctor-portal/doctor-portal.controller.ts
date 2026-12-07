import { Body, Controller, Get, Ip, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AuthUser,
  CurrentUser,
  JwtAuthGuard,
  Roles,
  RolesGuard,
  TenantGuard,
} from '../../common/auth';
import { UserRole } from '../../database/enums';
import { DoctorPortalService } from './doctor-portal.service';
import { UpdateDoctorProfileDto } from './dto/doctor-profile.dto';

@ApiTags('Doctor Portal')
@ApiBearerAuth()
@Controller('doctor/profile')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(UserRole.DOCTOR)
export class DoctorPortalController {
  constructor(private readonly doctorPortalService: DoctorPortalService) {}

  @Get()
  @ApiOperation({ summary: 'Get the signed-in doctor profile and direct booking link info' })
  getProfile(@CurrentUser() user: AuthUser) {
    return this.doctorPortalService.getProfile(user);
  }

  @Patch()
  @ApiOperation({ summary: 'Update own public doctor profile (education, experience, bio)' })
  updateProfile(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateDoctorProfileDto,
    @Ip() ip: string,
  ) {
    return this.doctorPortalService.updateProfile(user, dto, ip ?? null);
  }
}
