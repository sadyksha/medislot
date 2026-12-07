import { Body, Controller, HttpCode, HttpStatus, Ip, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AssistantService } from './assistant.service';
import { AssistantChatDto } from './dto/assistant.dto';

@ApiTags('Public AI Assistant')
@Controller('public/:slug/assistant')
export class AssistantController {
  constructor(private readonly assistantService: AssistantService) {}

  @Post('chat')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Chat with the clinic AI booking assistant (powered by Groq)',
  })
  @ApiParam({ name: 'slug', example: 'city-clinic' })
  chat(
    @Param('slug') slug: string,
    @Body() dto: AssistantChatDto,
    @Ip() ip: string,
  ) {
    return this.assistantService.chat(slug, dto, ip ?? null);
  }
}
