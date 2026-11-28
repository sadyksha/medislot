import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles, RolesGuard, TenantGuard } from '../../common/auth';
import { UserRole } from '../../database/enums';
import { CreateDoctorDto, ListDoctorsQueryDto, UpdateDoctorDto } from './dto/doctor.dto';
import { DoctorsService } from './doctors.service';

@ApiTags('Doctors')
@ApiBearerAuth()
@Controller('admin/doctors')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(UserRole.CLINIC_ADMIN)
export class DoctorsController {
  constructor(private readonly doctorsService: DoctorsService) {}

  @Get()
  @ApiOperation({ summary: 'List doctors with optional search and filters' })
  list(@Query() query: ListDoctorsQueryDto, @CurrentUser() user: AuthUser) {
    return this.doctorsService.list(user.clinicId!, query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a doctor profile' })
  create(@Body() dto: CreateDoctorDto, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.doctorsService.create(user.clinicId!, dto, user, req.ip);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a doctor profile' })
  get(@Param('id', new ParseUUIDPipe()) id: string, @CurrentUser() user: AuthUser) {
    return this.doctorsService.get(user.clinicId!, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a doctor profile, or deactivate/activate them' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateDoctorDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.doctorsService.update(user.clinicId!, id, dto, user, req.ip);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remove a doctor. Refused while upcoming bookings exist.' })
  remove(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.doctorsService.remove(user.clinicId!, id, user, req.ip);
  }
}
