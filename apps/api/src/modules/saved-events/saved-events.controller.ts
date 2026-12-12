import { Controller, Delete, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { SavedEventsService } from './saved-events.service.js';

@ApiTags('Saved Events')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('saved-events')
export class SavedEventsController {
  constructor(private readonly savedEventsService: SavedEventsService) {}

  @Get()
  @ApiOperation({ summary: 'List bookmarked events for the authenticated user' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.savedEventsService.listSavedEvents(user.id);
  }

  @Get('recommendations')
  @ApiOperation({ summary: 'Rule-based upcoming recommendations from user activity' })
  recommendations(@CurrentUser() user: AuthenticatedUser) {
    return this.savedEventsService.getRecommendations(user.id);
  }

  @Post(':eventId')
  @ApiOperation({ summary: 'Bookmark an event' })
  save(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.savedEventsService.saveEvent(user.id, eventId);
  }

  @Delete(':eventId')
  @ApiOperation({ summary: 'Remove an event bookmark' })
  remove(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.savedEventsService.removeSavedEvent(user.id, eventId);
  }
}
