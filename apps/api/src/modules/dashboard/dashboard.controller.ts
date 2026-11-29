import { Controller, Get, Header, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  AuthUser,
  CurrentUser,
  JwtAuthGuard,
  Roles,
  RolesGuard,
  TenantGuard,
} from '../../common/auth';
import { UserRole } from '../../database/enums';
import { DashboardService } from './dashboard.service';
import { DashboardExportQueryDto, DashboardQueryDto } from './dto/dashboard.dto';

@ApiTags('Dashboard')
@ApiBearerAuth()
@Controller('admin/dashboard')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(UserRole.CLINIC_ADMIN)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  @ApiOperation({
    summary: 'Clinic overview: today counts, daily/weekly earnings, 7-day trend, doctor workload, and upcoming bookings',
  })
  getOverview(@CurrentUser() user: AuthUser, @Query() query: DashboardQueryDto) {
    return this.dashboardService.getOverview(user.clinicId!, query);
  }

  @Get('export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @ApiOperation({ summary: 'Export daily bookings and revenue summary as CSV' })
  async exportSummary(
    @CurrentUser() user: AuthUser,
    @Query() query: DashboardExportQueryDto,
    @Res() res: Response,
  ) {
    const { filename, csv } = await this.dashboardService.exportSummaryCsv(user.clinicId!, query);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }
}
