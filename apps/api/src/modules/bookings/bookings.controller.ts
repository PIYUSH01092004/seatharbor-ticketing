import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import type { RequestWithId } from '../../common/middleware/correlation-id.middleware.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { BookingsService } from './bookings.service.js';
import { BookTicketsDto, MyBookingsQueryDto } from './dto/bookings.dto.js';

@ApiTags('Bookings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post('events/:id/book')
  @ApiOperation({ summary: 'Book tickets atomically for an upcoming event' })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Optional client-supplied idempotency token for safe retry deduplication',
  })
  async bookTickets(
    @Param('id', ParseUUIDPipe) eventId: string,
    @Body() dto: BookTicketsDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: RequestWithId,
    @Res({ passthrough: true }) res: Response,
  ) {
    const booking = await this.bookingsService.bookTickets(
      eventId,
      dto.tickets,
      user,
      idempotencyKey,
      req.requestId,
    );
    res.status(booking.idempotentReplay ? HttpStatus.OK : HttpStatus.CREATED);
    res.setHeader('X-Idempotent-Replay', booking.idempotentReplay ? 'true' : 'false');
    return booking;
  }

  @Get('bookings/me')
  @ApiOperation({ summary: 'List bookings belonging to the authenticated user' })
  myBookings(@CurrentUser() user: AuthenticatedUser, @Query() query: MyBookingsQueryDto) {
    return this.bookingsService.getMyBookings(user.id, query);
  }

  @Post('bookings/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel an owned booking before event start and restore seats' })
  cancelBooking(
    @Param('id', ParseUUIDPipe) bookingId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithId,
  ) {
    return this.bookingsService.cancelBooking(bookingId, user, req.requestId);
  }

  @Get('bookings/reference/:reference')
  @ApiOperation({ summary: 'Look up a verifiable digital ticket by reference (owner or admin)' })
  getByReference(@Param('reference') reference: string, @CurrentUser() user: AuthenticatedUser) {
    return this.bookingsService.getByReference(reference, user);
  }

  @Post('bookings/reference/:reference/check-in')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Single-use ticket check-in verification (Admin only)' })
  checkIn(
    @Param('reference') reference: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithId,
  ) {
    return this.bookingsService.checkInByReference(reference, user, req.requestId);
  }
}
