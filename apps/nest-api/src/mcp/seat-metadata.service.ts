import { Injectable } from '@nestjs/common';
import { normalizeSearchText as normalize } from '../common/normalize-search-text';
import { FALLBACK_LAYOUT, SEAT_LAYOUTS } from './seat-layouts';
import {
  SeatLayoutDefinition,
  SeatLayoutResponse,
  SeatOption,
  SeatSide,
} from './mcp.types';

export const MCP_CACHE_TTL_SECONDS = 600;
export const MCP_CACHE_MAX_ENTRIES = 256;

const externalScope = [
  '극장 기본 정보',
  '층 / 공식 구역 정보',
  'AI 설명용 블록',
  '좌석 배치도 링크',
];
const mappingRules = [
  '내부 theaters.name을 기준으로 외부 극장명을 정규화한다.',
  '공식 구역은 seatSection 후보로만 제공한다.',
  '왼쪽/중앙/오른쪽 블록은 AI 설명용이며 리뷰 저장값으로 강제하지 않는다.',
  '외부 조회가 실패하면 내부 작성 흐름을 막지 않고 fallback 레이아웃을 반환한다.',
];

@Injectable()
export class SeatMetadataService {
  private readonly cache = new Map<
    string,
    { expiresAt: number; response: SeatLayoutResponse }
  >();

  listSupportedTheaters(): string[] {
    return SEAT_LAYOUTS.map((layout) => layout.canonicalName);
  }

  getSeatLayout(
    theaterName: string,
    simulateFailure = false,
  ): SeatLayoutResponse {
    const key = `${normalize(theaterName)}:failure=${simulateFailure}`;
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt >= Date.now()) {
      return { ...structuredClone(cached.response), cached: true };
    }
    this.cache.delete(key);

    const matched = simulateFailure ? undefined : this.findLayout(theaterName);
    const response = this.toResponse(
      theaterName,
      matched ?? FALLBACK_LAYOUT,
      !matched,
    );
    for (const [cachedKey, item] of this.cache) {
      if (item.expiresAt < Date.now()) this.cache.delete(cachedKey);
    }
    if (this.cache.size >= MCP_CACHE_MAX_ENTRIES) {
      for (const oldest of this.cache.keys()) {
        this.cache.delete(oldest);
        break;
      }
    }
    this.cache.set(key, {
      expiresAt: Date.now() + MCP_CACHE_TTL_SECONDS * 1000,
      response: structuredClone(response),
    });
    return response;
  }

  getSectionSide(
    theaterName: string | null | undefined,
    floor: string | null | undefined,
    section: string | null | undefined,
  ): SeatSide | null {
    if (!theaterName || !section) return null;
    const layout = this.findLayout(theaterName);
    if (!layout) return null;

    const normalizedSection = section.trim().toUpperCase();
    for (const floorName of floor ? [floor] : layout.floors) {
      const side = layout.sectionSidesByFloor[floorName]?.[normalizedSection];
      if (side) return side;
    }
    for (const sides of Object.values(layout.sectionSidesByFloor)) {
      if (sides[normalizedSection]) return sides[normalizedSection];
    }
    return null;
  }

  refreshCache(): number {
    const cleared = this.cache.size;
    this.cache.clear();
    return cleared;
  }

  private findLayout(theaterName: string): SeatLayoutDefinition | undefined {
    const name = normalize(theaterName);
    const exact = SEAT_LAYOUTS.find(
      (layout) =>
        normalize(layout.canonicalName) === name ||
        layout.aliases.some((alias) => normalize(alias) === name),
    );
    return (
      exact ??
      SEAT_LAYOUTS.find((layout) =>
        layout.aliases.some(
          (alias) =>
            normalize(alias).includes(name) || name.includes(normalize(alias)),
        ),
      )
    );
  }

  private toResponse(
    theaterName: string,
    layout: SeatLayoutDefinition,
    isFallback: boolean,
  ): SeatLayoutResponse {
    const option = (value: string, label: string): SeatOption => ({
      value,
      label,
    });
    return {
      theaterName,
      canonicalTheaterName: layout.canonicalName,
      source: isFallback ? 'fallback-seat-metadata' : 'local-mcp-seat-metadata',
      status: isFallback ? 'fallback' : 'ok',
      cached: false,
      isFallback,
      updatedAt: new Date().toISOString(),
      floors: layout.floors.map((floor) => option(floor, floor)),
      sectionsByFloor: Object.fromEntries(
        layout.floors.map((floor) => [
          floor,
          (layout.sectionsByFloor[floor] ?? []).map((section) =>
            option(section, `${section}구역`),
          ),
        ]),
      ),
      sectionSidesByFloor: structuredClone(layout.sectionSidesByFloor),
      aiBlocksByFloor: Object.fromEntries(
        layout.floors.map((floor) => [
          floor,
          [
            option('left', '왼쪽블록'),
            option('center', '중앙블록'),
            option('right', '오른쪽블록'),
          ],
        ]),
      ),
      seatMapUrl: layout.seatMapUrl,
      metadata: {
        externalScope: [...externalScope],
        mappingRules: [...mappingRules],
        cacheTtlSeconds: MCP_CACHE_TTL_SECONDS,
      },
    };
  }
}
