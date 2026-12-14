import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ExternalMusicalMetadataService } from './external-musical-metadata.service';
import { SeatMetadataService } from './seat-metadata.service';

function parseFailure(value: string | undefined): boolean {
  if (value === undefined) return false;
  switch (value.toLowerCase()) {
    case '1':
    case 'true':
    case 'on':
    case 'yes':
      return true;
    case '0':
    case 'false':
    case 'off':
    case 'no':
      return false;
    default:
      throw new BadRequestException('simulateFailure must be a boolean');
  }
}

@Controller('mcp')
export class McpController {
  constructor(
    private readonly seatMetadata: SeatMetadataService,
    private readonly externalMusicalMetadata: ExternalMusicalMetadataService,
  ) {}

  @Get('seat-layouts/:theaterName')
  getSeatLayout(
    @Param('theaterName') theaterName: string,
    @Query('simulateFailure') simulateFailure?: string,
  ) {
    return this.seatMetadata.getSeatLayout(
      theaterName,
      parseFailure(simulateFailure),
    );
  }

  @Get('musical-productions/:musicalTitle')
  getMusicalProduction(@Param('musicalTitle') musicalTitle: string) {
    const production = this.externalMusicalMetadata.lookup(musicalTitle);
    if (!production) {
      throw new NotFoundException('External musical production not found');
    }
    return production;
  }

  @Post('cache/refresh')
  @HttpCode(200)
  refreshCache() {
    return { refreshed: true, clearedKeys: this.seatMetadata.refreshCache() };
  }
}
