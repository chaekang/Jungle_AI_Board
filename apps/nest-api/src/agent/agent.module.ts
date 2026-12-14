import { Module } from '@nestjs/common';
import { MetadataModule } from '../metadata/metadata.module';
import { SeatReviewsModule } from '../seat-reviews/seat-reviews.module';
import { RagModule } from '../rag/rag.module';
import { McpModule } from '../mcp/mcp.module';
import { AgentController } from './agent.controller';
import { DemoController } from './demo.controller';
import { SeatAgentService } from './seat-agent.service';
import { PerformanceAgentService } from './performance-agent.service';

@Module({
  imports: [MetadataModule, SeatReviewsModule, RagModule, McpModule],
  controllers: [AgentController, DemoController],
  providers: [SeatAgentService, PerformanceAgentService],
})
export class AgentModule {}
