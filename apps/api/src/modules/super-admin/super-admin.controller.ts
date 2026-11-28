import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles, RolesGuard } from '../../common/auth';
import { UserRole } from '../../database/enums';
import { CreateClinicDto } from './dto/create-clinic.dto';
import { UpdateClinicStatusDto } from './dto/update-clinic-status.dto';
import { SuperAdminService } from './super-admin.service';

@ApiTags('Super Admin')
@ApiBearerAuth()
@Controller('super-admin/clinics')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
export class SuperAdminController {
  constructor(private readonly superAdminService: SuperAdminService) {}

  @Get()
  @ApiOperation({ summary: 'List all clinics with summary metrics' })
  listClinics() {
    return this.superAdminService.listClinics();
  }

  @Post()
  @ApiOperation({ summary: 'Onboard a new clinic and provision its initial Clinic Admin' })
  createClinic(@Body() dto: CreateClinicDto, @CurrentUser() actor: AuthUser) {
    return this.superAdminService.createClinic(dto, actor);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Update clinic lifecycle status (demo, active, blocked)' })
  updateStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateClinicStatusDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.superAdminService.updateClinicStatus(id, dto, actor);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Soft-delete a clinic' })
  deleteClinic(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.superAdminService.deleteClinic(id, actor);
  }
}
