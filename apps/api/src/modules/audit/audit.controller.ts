import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles, RolesGuard, TenantGuard } from '../../common/auth';
import { UserRole } from '../../database/enums';
import { AuditService } from './audit.service';
import { ListAuditQueryDto } from './dto/audit.dto';

@ApiTags('Audit')
@ApiBearerAuth()
@Controller('admin/audit-logs')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(UserRole.CLINIC_ADMIN)
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @ApiOperation({ summary: 'Audit trail for this clinic, newest first, by clinic-local date range' })
  list(@Query() query: ListAuditQueryDto, @CurrentUser() user: AuthUser) {
    return this.auditService.list(user.clinicId!, query);
  }
}
