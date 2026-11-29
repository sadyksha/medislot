import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles, RolesGuard, TenantGuard } from '../../common/auth';
import { UserRole } from '../../database/enums';
import { BookingsService } from './bookings.service';
import { ListBookingsQueryDto, UpdateBookingStatusDto } from './dto/bookings.dto';

/** Doctor Portal: a doctor sees and progresses only their own bookings. */
@ApiTags('Doctor Portal')
@ApiBearerAuth()
@Controller('doctor/bookings')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(UserRole.DOCTOR)
export class DoctorBookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Get()
  @ApiOperation({ summary: 'List my bookings for a day or date range' })
  list(@Query() query: ListBookingsQueryDto, @CurrentUser() user: AuthUser) {
    return this.bookingsService.listForDoctor(user, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one of my bookings' })
  get(@Param('id', new ParseUUIDPipe()) id: string, @CurrentUser() user: AuthUser) {
    return this.bookingsService.getForDoctor(user, id);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Progress one of my visits: in session, completed, or no-show' })
  updateStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateBookingStatusDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.bookingsService.progressForDoctor(user, id, dto, req.ip ?? null);
  }
}
