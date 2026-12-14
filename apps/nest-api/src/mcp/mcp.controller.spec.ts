import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ExternalMusicalMetadataService } from './external-musical-metadata.service';
import { McpController } from './mcp.controller';
import { SeatMetadataService } from './seat-metadata.service';

describe('McpController', () => {
  let controller: McpController;

  beforeEach(() => {
    controller = new McpController(
      new SeatMetadataService(),
      new ExternalMusicalMetadataService(),
    );
  });

  it('uses the requested theater and defaults to normal lookup', () => {
    expect(controller.getSeatLayout('TOM 1관').canonicalTheaterName).toBe(
      'TOM 1관',
    );
  });

  it.each(['true', 'TRUE', '1', 'yes', 'on'])(
    'accepts FastAPI compatible true query values (%s)',
    (value) =>
      expect(controller.getSeatLayout('TOM 1관', value).isFallback).toBe(true),
  );

  it.each(['false', 'FALSE', '0', 'no', 'off'])(
    'accepts FastAPI compatible false query values (%s)',
    (value) =>
      expect(controller.getSeatLayout('TOM 1관', value).isFallback).toBe(false),
  );

  it('rejects invalid boolean query values', () => {
    expect(() => controller.getSeatLayout('TOM 1관', 'maybe')).toThrow(
      BadRequestException,
    );
  });

  it('returns 404 for an unknown musical', () => {
    expect(() => controller.getMusicalProduction('알 수 없는 작품')).toThrow(
      NotFoundException,
    );
  });

  it('returns the migrated camelCase production response', () => {
    expect(controller.getMusicalProduction('시카고')).toMatchObject({
      musicalTitle: '시카고',
      source: 'external-musical-metadata',
      sourceUrl: null,
    });
  });

  it('reports how many cached layouts were cleared', () => {
    controller.getSeatLayout('TOM 1관');
    controller.getSeatLayout('블루스퀘어');
    expect(controller.refreshCache()).toEqual({
      refreshed: true,
      clearedKeys: 2,
    });
    expect(controller.getSeatLayout('TOM 1관').cached).toBe(false);
  });
});
