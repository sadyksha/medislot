import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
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
import { ClinicService } from './clinic.service';
import { UpdateClinicSettingsDto } from './dto/update-clinic-settings.dto';

@ApiTags('Clinic Settings')
@ApiBearerAuth()
@Controller('admin/clinic')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(UserRole.CLINIC_ADMIN)
export class ClinicController {
  constructor(private readonly clinicService: ClinicService) {}

  @Get()
  @ApiOperation({ summary: 'Get current clinic settings' })
  getSettings(@CurrentUser() user: AuthUser) {
    return this.clinicService.getSettings(user.clinicId!);
  }

  @Patch()
  @ApiOperation({ summary: 'Update clinic profile, working days, geofence, and branding' })
  updateSettings(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateClinicSettingsDto,
  ) {
    return this.clinicService.updateSettings(user.clinicId!, dto, user);
  }
}
