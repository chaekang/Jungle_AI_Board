import { Module } from '@nestjs/common';
import { ExternalMusicalMetadataService } from './external-musical-metadata.service';
import { McpController } from './mcp.controller';
import { SeatMetadataService } from './seat-metadata.service';
import { PerformanceMcpService } from './performance-mcp.service';
import { ExternalSeatReviewsService } from './external-seat-reviews.service';

@Module({
  controllers: [McpController],
  providers: [
    SeatMetadataService,
    ExternalMusicalMetadataService,
    PerformanceMcpService,
    ExternalSeatReviewsService,
  ],
  exports: [
    SeatMetadataService,
    ExternalMusicalMetadataService,
    PerformanceMcpService,
    ExternalSeatReviewsService,
  ],
})
export class McpModule {}
