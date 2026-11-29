import {
  Body,
  Controller,
  Get,
  HttpCode,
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
import { BookingsService } from './bookings.service';
import {
  CancelBookingDto,
  CreateAdminBookingDto,
  ListBookingsQueryDto,
  RescheduleBookingDto,
  UpdateBookingStatusDto,
} from './dto/bookings.dto';

@ApiTags('Bookings')
@ApiBearerAuth()
@Controller('admin/bookings')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(UserRole.CLINIC_ADMIN)
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Get()
  @ApiOperation({ summary: 'List bookings by day or date range, with filters and pagination' })
  list(@Query() query: ListBookingsQueryDto, @CurrentUser() user: AuthUser) {
    return this.bookingsService.list(user.clinicId!, query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a booking as clinic admin (walk-in or phone)' })
  create(
    @Body() dto: CreateAdminBookingDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.bookingsService.create(user.clinicId!, dto, user, req.ip ?? null);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one booking' })
  get(@Param('id', new ParseUUIDPipe()) id: string, @CurrentUser() user: AuthUser) {
    return this.bookingsService.get(user.clinicId!, id);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Progress a booking: arrived, in session, completed, or no-show' })
  updateStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateBookingStatusDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.bookingsService.updateStatus(user.clinicId!, id, dto, user, req.ip ?? null);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cancel a confirmed booking and release its slot' })
  cancel(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelBookingDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.bookingsService.cancel(user.clinicId!, id, dto, user, req.ip ?? null);
  }

  @Post(':id/reschedule')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Move a confirmed booking to another open slot with the same doctor. Returns the new booking.',
  })
  reschedule(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RescheduleBookingDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.bookingsService.reschedule(user.clinicId!, id, dto, user, req.ip ?? null);
  }
}
