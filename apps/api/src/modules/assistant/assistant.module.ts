import { Module } from '@nestjs/common';
import { PublicBookingModule } from '../public-booking/public-booking.module';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';

@Module({
  imports: [PublicBookingModule],
  controllers: [AssistantController],
  providers: [AssistantService],
})
export class AssistantModule {}
