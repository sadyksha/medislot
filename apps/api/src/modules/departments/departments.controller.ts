import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  AuthUser,
  CurrentUser,
  JwtAuthGuard,
  Roles,
  RolesGuard,
  TenantGuard,
} from '../../common/auth';
import { UserRole } from '../../database/enums';
import { CreateDepartmentDto, UpdateDepartmentDto } from './dto/department.dto';
import { DepartmentsService } from './departments.service';

@ApiTags('Departments')
@ApiBearerAuth()
@Controller('admin/departments')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(UserRole.CLINIC_ADMIN)
export class DepartmentsController {
  constructor(private readonly departmentsService: DepartmentsService) {}

  @Get()
  @ApiOperation({ summary: 'List departments with doctor counts' })
  list(@CurrentUser() user: AuthUser) {
    return this.departmentsService.list(user.clinicId!);
  }

  @Post()
  @ApiOperation({ summary: 'Create a department' })
  create(@Body() dto: CreateDepartmentDto, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.departmentsService.create(user.clinicId!, dto, user, req.ip);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename, describe, or activate/deactivate a department' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateDepartmentDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.departmentsService.update(user.clinicId!, id, dto, user, req.ip);
  }
}
