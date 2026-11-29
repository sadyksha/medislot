import {
  Body,
  Controller,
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
import {
  BillableBookingsQueryDto,
  CreateInvoiceDto,
  EarningsQueryDto,
  ListInvoicesQueryDto,
  MarkInvoicePaidDto,
} from './dto/invoice.dto';
import { InvoicesService } from './invoices.service';

@ApiTags('Invoices')
@ApiBearerAuth()
@Controller('admin/invoices')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(UserRole.CLINIC_ADMIN)
export class InvoicesController {
  constructor(private readonly invoicesService: InvoicesService) {}

  // Static routes come before ':id' so they are not captured as an id.

  @Get('billable-bookings')
  @ApiOperation({ summary: 'Bookings for one day, with their invoice status' })
  billableBookings(@Query() query: BillableBookingsQueryDto, @CurrentUser() user: AuthUser) {
    return this.invoicesService.billableBookings(user.clinicId!, query);
  }

  @Get('earnings')
  @ApiOperation({ summary: 'Collected and outstanding totals, by day and by doctor' })
  earnings(@Query() query: EarningsQueryDto, @CurrentUser() user: AuthUser) {
    return this.invoicesService.earnings(user.clinicId!, query);
  }

  @Get()
  @ApiOperation({ summary: 'List invoices, optionally filtered by status, doctor, or date range' })
  list(@Query() query: ListInvoicesQueryDto, @CurrentUser() user: AuthUser) {
    return this.invoicesService.list(user.clinicId!, query);
  }

  @Post()
  @ApiOperation({ summary: 'Issue an invoice for a booking' })
  create(@Body() dto: CreateInvoiceDto, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.invoicesService.create(user.clinicId!, dto, user, req.ip);
  }

  @Patch(':id/payment')
  @ApiOperation({ summary: 'Record payment for an invoice' })
  markPaid(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: MarkInvoicePaidDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.invoicesService.markPaid(user.clinicId!, id, dto, user, req.ip);
  }
}
