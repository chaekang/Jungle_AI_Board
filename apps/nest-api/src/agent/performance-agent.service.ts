import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { normalizeSearchText } from '../common/normalize-search-text';
import { PerformanceMcpService } from '../mcp/performance-mcp.service';
import { performanceSearchInput } from '../mcp/performance-search';
import { MetadataService } from '../metadata/metadata.service';

function nameKey(name: string) {
  return normalizeSearchText(name.normalize('NFKC')).replace(
    /[^a-z0-9가-힣]/g,
    '',
  );
}

function musicalKey(title: string) {
  return nameKey(
    title
      .replace(/^뮤지컬\s+/, '')
      .replace(
        /\s*\[(?:서울|대학로|부산|대구|인천|광주|대전|울산|세종|제주)\]\s*$/,
        '',
      ),
  );
}

@Injectable()
export class PerformanceAgentService {
  private readonly logger = new Logger(PerformanceAgentService.name);

  constructor(
    private readonly mcp: PerformanceMcpService,
    private readonly metadata: MetadataService,
  ) {}

  async search(body: unknown) {
    const input = performanceSearchInput.safeParse(body);
    if (!input.success) {
      throw new BadRequestException(
        '날짜 순서와 지역을 확인해 주세요. 공연은 최대 31일까지 검색할 수 있어요.',
      );
    }
    if (!this.mcp.enabled) {
      throw new ServiceUnavailableException('공연 검색을 사용할 수 없어요.');
    }

    const result = await this.mcp.search(input.data).catch(() => {
      this.logger.warn('KOPIS MCP search failed');
      throw new ServiceUnavailableException(
        '공연 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.',
      );
    });
    if (!result.performances.length) return { ...result, performances: [] };

    const [theaters, localPerformances] = await Promise.all([
      this.metadata.getTheaters().catch(() => []),
      this.metadata.getPerformances({}).catch(() => []),
    ]);
    return {
      ...result,
      performances: result.performances.map((performance) => {
        const matchingTheaters = theaters.filter(
          ({ name }) => nameKey(name) === nameKey(performance.theaterName),
        );
        const theater =
          matchingTheaters.length === 1 ? matchingTheaters[0] : null;
        const musicalIds = new Set(
          localPerformances
            .filter(
              ({ theaterId, musicalTitle }) =>
                theaterId === theater?.id &&
                musicalKey(musicalTitle) === musicalKey(performance.title),
            )
            .map(({ musicalId }) => musicalId),
        );
        const musicalId = musicalIds.size === 1 ? [...musicalIds][0] : null;
        return {
          ...performance,
          reviewTarget: theater ? { theaterId: theater.id, musicalId } : null,
        };
      }),
    };
  }
}
