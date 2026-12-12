import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { SavedEventsController } from './saved-events.controller.js';
import { SavedEventsService } from './saved-events.service.js';

@Module({
  imports: [AuthModule],
  controllers: [SavedEventsController],
  providers: [SavedEventsService],
  exports: [SavedEventsService],
})
export class SavedEventsModule {}
