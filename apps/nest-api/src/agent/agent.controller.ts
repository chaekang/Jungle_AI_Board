import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { RagQuestionRateLimitGuard } from '../rag/rag-question-rate-limit.guard';
import { SeatRecommendationDto } from './dto/seat-recommendation.dto';
import { SeatAgentService } from './seat-agent.service';
import { PerformanceAgentService } from './performance-agent.service';

@Controller('agent')
export class AgentController {
  constructor(
    private readonly agent: SeatAgentService,
    private readonly performances: PerformanceAgentService,
  ) {}

  @Post('seat-recommendations')
  @HttpCode(200)
  @UseGuards(RagQuestionRateLimitGuard)
  recommend(@Body() request: SeatRecommendationDto) {
    return this.agent.recommend(request);
  }

  @Post('performance-search')
  @HttpCode(200)
  @UseGuards(RagQuestionRateLimitGuard)
  searchPerformances(@Body() request: unknown) {
    return this.performances.search(request);
  }
}
