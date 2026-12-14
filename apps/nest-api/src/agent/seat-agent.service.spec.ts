import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SeatAgentService } from './seat-agent.service';
import { SeatRecommendationDto } from './dto/seat-recommendation.dto';
import { MetadataService } from '../metadata/metadata.service';
import { SeatReviewsService } from '../seat-reviews/seat-reviews.service';
import { RagService } from '../rag/rag.service';
import { SeatMetadataService } from '../mcp/seat-metadata.service';
import { ExternalMusicalMetadataService } from '../mcp/external-musical-metadata.service';
import { ExternalSeatReviewsService } from '../mcp/external-seat-reviews.service';
import cases from './agent-regression-cases.json';
import { asksOp } from './agent-query-parser';
import type { SeatReviewQueryDto } from '../seat-reviews/dto/seat-review-query.dto';

describe('SeatAgentService migration regression', () => {
  describe('external seat review fallback', () => {
    const question = '샤롯데씨어터 1층 B구역 1열 20번 시야 어때?';
    const external = {
      title: '외부 관람 후기', url: 'https://reviews.example/20',
      theaterName: '샤롯데씨어터', seat: '1층 B구역 1열 20번',
      excerpt: '난간이 시야에 조금 들어왔어요.', performanceMatches: true,
    };
    const internal = {
      id: '10', theater: { name: '샤롯데씨어터' }, musical: { title: '킹키부츠' },
      seat: { floor: '1층', section: 'B', row: '1', number: '21' },
      performance: null, tags: [], ratings: { view: 4 }, content: '무대가 잘 보여요.',
    };
    function setup(findAll: jest.Mock) {
      const search = jest.fn().mockResolvedValue([external]);
      const service = new SeatAgentService(
        { getTheaters: () => Promise.resolve([{ name: '샤롯데씨어터' }]), getMusicals: () => Promise.resolve([]) } as unknown as MetadataService,
        { findAll } as unknown as SeatReviewsService,
        {} as RagService,
        new SeatMetadataService(),
        new ExternalMusicalMetadataService(),
        { enabled: true, search } as unknown as ExternalSeatReviewsService,
      );
      return { service, search };
    }

    it('adds external evidence when there are no direct reviews', async () => {
      const { service, search } = setup(jest.fn().mockResolvedValue({ items: [], hasNext: false }));
      const response = await service.recommend(plainToInstance(SeatRecommendationDto, { question, useRag: false }));
      expect(search).toHaveBeenCalledTimes(1);
      expect(response.externalEvidence).toEqual([external]);
      expect(response.recommendation).toContain(external.excerpt);
      expect(response.evidenceReviews).toEqual([]);
    });

    it('skips Exa if any direct review exists', async () => {
      const { service, search } = setup(jest.fn().mockResolvedValue({
        items: [{ ...internal, seat: { ...internal.seat, number: '20' } }], hasNext: false,
      }));
      await service.recommend(plainToInstance(SeatRecommendationDto, { question, useRag: false }));
      expect(search).not.toHaveBeenCalled();
    });

    it('skips Exa when local review lookup fails', async () => {
      const { service, search } = setup(jest.fn().mockRejectedValue(new Error('unavailable')));
      await service.recommend(plainToInstance(SeatRecommendationDto, { question, useRag: false }));
      expect(search).not.toHaveBeenCalled();
    });

    it('searches only the missing comparison candidate and keeps the ranking on hold', async () => {
      const { service, search } = setup(
        jest.fn().mockImplementation((query: SeatReviewQueryDto) => Promise.resolve({
          items: query.seatNumber === '20' ? [] : [internal], hasNext: false,
        })),
      );
      const response = await service.recommend(plainToInstance(SeatRecommendationDto, {
        question: '샤롯데씨어터 두 좌석 비교해줘',
        useRag: false,
        candidates: [
          { floor: '1층', section: 'B', row: '1', seatNumber: '20' },
          { floor: '1층', section: 'B', row: '1', seatNumber: '21' },
        ],
      }));
      expect(search).toHaveBeenCalledTimes(1);
      expect(search).toHaveBeenCalledWith(expect.objectContaining({ number: '20' }), expect.anything());
      expect(response.externalEvidence).toEqual([external]);
      expect(response.recommendation).toContain('우열을 판단할 후기가 부족합니다');
      expect(response.evidenceReviews.every((review) => review.id === internal.id)).toBe(true);
    });
  });

  it.each(['opera 좌석 추천', 'open 좌석', 'options 좌석', '오페라 OP석이'])(
    'does not treat an English word as an OP seat: %s',
    (question) => {
      expect(asksOp(question)).toBe(false);
    },
  );
  it.each(['OP석 어때?', 'op seat', '오피 괜찮아?'])(
    'recognizes OP seat references: %s',
    (question) => {
      expect(asksOp(question)).toBe(true);
    },
  );

  it('cancels overdue RAG requests and returns a local fallback', async () => {
    jest.useFakeTimers();
    const originalTimeout = process.env.AGENT_RAG_TIMEOUT_MS;
    process.env.AGENT_RAG_TIMEOUT_MS = '25';
    let capturedSignal: AbortSignal | undefined;
    const rag = {
      ask: (_question: string, _limit: number, signal: AbortSignal) => {
        capturedSignal = signal;
        return new Promise<never>((_, reject) =>
          signal.addEventListener(
            'abort',
            () => reject(new Error('cancelled')),
            { once: true },
          ),
        );
      },
    };
    const service = new SeatAgentService(
      {
        getTheaters: () => Promise.resolve([]),
        getMusicals: () => Promise.resolve([]),
      } as unknown as MetadataService,
      {
        findAll: () => Promise.resolve({ items: [], hasNext: false }),
      } as unknown as SeatReviewsService,
      rag as unknown as RagService,
      new SeatMetadataService(),
      new ExternalMusicalMetadataService(),
    );
    try {
      const pending = service.recommend(
        plainToInstance(SeatRecommendationDto, { question: '좌석 추천해줘' }),
      );
      await jest.advanceTimersByTimeAsync(30);
      expect((await pending).ragStatus).toBe('fallback');
      expect(capturedSignal?.aborted).toBe(true);
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      if (originalTimeout === undefined)
        delete process.env.AGENT_RAG_TIMEOUT_MS;
      else process.env.AGENT_RAG_TIMEOUT_MS = originalTimeout;
      jest.useRealTimers();
    }
  });

  it('still attempts RAG when a normal review search fails', async () => {
    const service = new SeatAgentService(
      {
        getTheaters: () => Promise.resolve([]),
        getMusicals: () => Promise.resolve([]),
      } as unknown as MetadataService,
      {
        findAll: () => Promise.reject(new Error('search unavailable')),
      } as unknown as SeatReviewsService,
      {
        ask: () => Promise.resolve({ answer: '대체 답변' }),
      } as unknown as RagService,
      new SeatMetadataService(),
      new ExternalMusicalMetadataService(),
    );
    const result = await service.recommend(
      plainToInstance(SeatRecommendationDto, { question: '좌석 추천해줘' }),
    );
    expect(result.ragStatus).toBe('ok');
    expect(result.recommendation).toBe('대체 답변');
  });

  it.each(cases.map((scenario, index) => [index, scenario] as const))(
    'preserves recommendation case %i',
    async (_, scenario) => {
      let cursor = 0;
      const next = (path: string, query?: SeatReviewQueryDto) => {
        const call = scenario.calls[cursor++];
        expect(call.path).toBe(path);
        if (query && 'params' in call && call.params) {
          const clean = (value: object) =>
            Object.fromEntries(
              Object.entries(value).filter(
                ([, part]) =>
                  part !== undefined && part !== null && part !== '',
              ),
            );
          expect(clean(query)).toEqual(clean(call.params));
        }
        if ('error' in call) throw new Error(call.error);
        return 'result' in call ? call.result : null;
      };
      const metadata = {
        getTheaters: jest.fn(() =>
          Promise.resolve().then(() => next('/theaters')),
        ),
        getMusicals: jest.fn(() =>
          Promise.resolve().then(() => next('/musicals')),
        ),
      };
      const reviews = {
        findAll: jest.fn((query: SeatReviewQueryDto) =>
          Promise.resolve().then(() => next('/seat-reviews/search', query)),
        ),
      };
      const rag = {
        ask: jest.fn(() =>
          Promise.resolve().then(() => next('/rag/questions')),
        ),
      };
      const service = new SeatAgentService(
        metadata as unknown as MetadataService,
        reviews as unknown as SeatReviewsService,
        rag as unknown as RagService,
        new SeatMetadataService(),
        new ExternalMusicalMetadataService(),
      );
      const request = plainToInstance(SeatRecommendationDto, scenario.request);
      if ('error' in scenario)
        await expect(service.recommend(request)).rejects.toThrow();
      else {
        const result = await service.recommend(request);
        expect(result).toEqual(scenario.expected);
      }
      expect(cursor).toBe(scenario.calls.length);
    },
  );

  it('recognizes the real metadata name contract for musicals', async () => {
    const service = new SeatAgentService(
      {
        getTheaters: () => Promise.resolve([]),
        getMusicals: () => Promise.resolve([{ id: '1', name: '팬텀' }]),
      } as unknown as MetadataService,
      {
        findAll: () => Promise.resolve({ items: [], hasNext: false }),
      } as unknown as SeatReviewsService,
      {} as RagService,
      new SeatMetadataService(),
      new ExternalMusicalMetadataService(),
    );
    const result = await service.recommend(
      plainToInstance(SeatRecommendationDto, {
        question: '팬텀 좌석 추천해줘',
        useRag: false,
      }),
    );
    expect(result.filters.musicalTitle).toBe('팬텀');
  });

  it.each([
    { candidates: [{ floor: '1층', row: '1', seatNumber: '8' }] },
    {
      candidates: [
        { floor: '1층', section: 'OP', row: '1', seatNumber: '8' },
        { floor: ' 1층 ', section: 'op', row: '1', seatNumber: '8' },
      ],
    },
    {
      candidates: [
        { floor: ' ', row: '1', seatNumber: '8' },
        { floor: '1층', row: '1', seatNumber: '9' },
      ],
    },
    { question: 'a'.repeat(501) },
    { priorities: ['invalid'] },
    { limit: 11 },
    { useRag: 'true' },
    { candidates: [null, null] },
  ])('rejects invalid recommendation input %j', async (input) => {
    const errors = await validate(
      plainToInstance(SeatRecommendationDto, {
        question: '좌석 비교해줘',
        ...input,
      }),
    );
    expect(errors.length).toBeGreaterThan(0);
  });
});
