import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { StrictQueryNumber, TrimOptionalString } from '../../common/dto/transforms.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { AdminService } from './admin.service.js';

class AdminPaginationDto {
  @IsOptional()
  @StrictQueryNumber()
  @IsInt()
  @Min(1)
  @Max(1000)
  page?: number = 1;

  @IsOptional()
  @StrictQueryNumber()
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 25;
}

class AdminBookingsQueryDto extends AdminPaginationDto {
  @IsOptional()
  @IsIn(['CONFIRMED', 'CANCELLED'])
  status?: 'CONFIRMED' | 'CANCELLED';

  @IsOptional()
  @TrimOptionalString()
  @IsString()
  @MaxLength(120)
  q?: string;
}

class AdminAuditQueryDto extends AdminPaginationDto {
  @IsOptional()
  @TrimOptionalString()
  @IsString()
  @MaxLength(80)
  action?: string;

  @IsOptional()
  @TrimOptionalString()
  @IsString()
  @MaxLength(80)
  entityType?: string;

  @IsOptional()
  @TrimOptionalString()
  @IsString()
  @MaxLength(120)
  q?: string;
}

@ApiTags('Admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('analytics')
  @ApiOperation({ summary: 'Real-time database-backed inventory & revenue analytics (Admin only)' })
  analytics() {
    return this.adminService.getAnalytics();
  }

  @Get('events')
  @ApiOperation({ summary: 'List all events including past and cancelled (Admin only)' })
  events(@Query() query: AdminPaginationDto) {
    return this.adminService.listAllEvents(query.page, query.limit);
  }

  @Get('bookings')
  @ApiOperation({
    summary: 'List platform bookings with optional search and status filter (Admin only)',
  })
  bookings(@Query() query: AdminBookingsQueryDto) {
    return this.adminService.listAllBookings(query.page, query.limit, {
      status: query.status,
      q: query.q,
    });
  }

  @Get('audit-logs')
  @ApiOperation({ summary: 'View filterable immutable audit log timeline (Admin only)' })
  auditLogs(@Query() query: AdminAuditQueryDto) {
    return this.adminService.listAuditLogs(query.page, query.limit, {
      action: query.action,
      entityType: query.entityType,
      q: query.q,
    });
  }

  @Get('export/bookings.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="seatharbor-bookings.csv"')
  @ApiOperation({ summary: 'Export bookings ledger as formula-safe CSV (Admin only)' })
  exportBookingsCsv() {
    return this.adminService.exportBookingsCsv();
  }
}
