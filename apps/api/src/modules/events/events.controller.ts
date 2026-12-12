import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import type { RequestWithId } from '../../common/middleware/correlation-id.middleware.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import {
  AddSeatsDto,
  CreateEventDto,
  ListEventsQueryDto,
  SearchEventsQueryDto,
  UpdateEventDto,
} from './dto/events.dto.js';
import { EventsService } from './events.service.js';

@ApiTags('Events')
@Controller('events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Get()
  @ApiOperation({ summary: 'List upcoming published events' })
  listUpcoming(@Query() query: ListEventsQueryDto) {
    return this.eventsService.listUpcomingEvents(query);
  }

  @Get('search')
  @ApiOperation({ summary: 'Search and filter events by name, venue, category, date, and price' })
  search(@Query() query: SearchEventsQueryDto) {
    return this.eventsService.searchEvents(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Retrieve full details for a single event' })
  getOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.eventsService.getEventById(id);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new event (Admin only)' })
  create(
    @Body() dto: CreateEventDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithId,
  ) {
    return this.eventsService.createEvent(dto, user, req.requestId);
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update event details (Admin only)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEventDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithId,
  ) {
    return this.eventsService.updateEvent(id, dto, user, req.requestId);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete an unbooked event (Admin only)' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithId,
  ) {
    return this.eventsService.deleteEvent(id, user, req.requestId);
  }

  @Post(':id/add-seats')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Atomically add seats to an event (Admin only)' })
  addSeats(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddSeatsDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithId,
  ) {
    return this.eventsService.addSeats(id, dto.seats, user, req.requestId);
  }
}
