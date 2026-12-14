import { ConfigService } from '@nestjs/config';
import type { AgentFilters } from '../agent/agent.types';
import {
  ExternalSeatReviewsService,
  matchExternalSeatReviews,
  seatReviewTarget,
} from './external-seat-reviews.service';

const filters: AgentFilters = {
  theaterName: '샤롯데씨어터',
  seatFloor: '1층',
  seatSection: 'B',
  seatRow: '1',
  seatNumber: '20',
  musicalTitle: '킹키부츠',
  seasonLabel: null,
  side: null,
  centerCore: false,
  aisleBlock: null,
  aisleOffset: null,
  priorities: [],
  budget: null,
};
const target = seatReviewTarget(filters)!;
const passage =
  '킹키부츠 샤롯데씨어터 1층 B구역 1열 20번에서 관람했어요. 앞쪽 난간이 시야에 살짝 보였어요.';
const sourceUrl = 'https://reviews.example/seat';
const toolResult = (text: string) => ({
  content: [
    {
      type: 'text',
      text:
        'Title: 샤롯데씨어터 20번 후기\nURL: ' +
        sourceUrl +
        '\nPublished: N/A\nAuthor: N/A\nHighlights:\n' +
        text,
    },
  ],
});

describe('external seat review evidence', () => {
  it('accepts a whole seat match with first-hand experience and a source', () => {
    expect(
      matchExternalSeatReviews(toolResult(passage), target, filters),
    ).toEqual([
      expect.objectContaining({
        url: sourceUrl,
        seat: '1층 B구역 1열 20번',
        performanceMatches: true,
      }),
    ]);
  });

  it.each([
    passage.replace('20번에서', '22번에서'),
    passage.replace('1열 20번', '11열 20번'),
    passage.replace('샤롯데씨어터', '블루스퀘어'),
    '이전에는 샤롯데씨어터도 갔어요. 오늘은 블루스퀘어 1층 B구역 1열 20번에서 관람했어요. 시야가 좋았어요.',
    '킹키부츠 샤롯데씨어터 1층 B구역 1열 20번에서 볼 예정이에요. 시야가 궁금해요.',
    passage.replace('관람했어요', '관람했다고 합니다'),
    passage + ' 그런데 이 후기는 22번 후기예요.',
    passage + ' 같은 공연장 1층 B구역 1열 22번에서 관람했어요.',
  ])('discards mismatched or unverified evidence: %s', (text) => {
    expect(matchExternalSeatReviews(toolResult(text), target, filters)).toEqual(
      [],
    );
  });

  it('treats work or season mismatches as reference evidence', () => {
    expect(
      matchExternalSeatReviews(toolResult(passage), target, {
        musicalTitle: '킹키부츠',
        seasonLabel: '2025 시즌',
      })[0].performanceMatches,
    ).toBe(false);
  });

  const labeledReview = [
    '- 좌석 : 1층 B구역 1열 20번',
    '- 관람 뮤지컬: 킹키부츠',
    '- 맨눈으로 봤는데 무대 양옆까지 잘 보였어요.',
    '- 좌석 : 1층 B구역 1열 22번',
    '- 앞쪽 난간이 시야에 보였어요.',
  ].join('\n\n');

  it('uses only the requested seat block from a first-hand roundup', () => {
    expect(
      matchExternalSeatReviews(toolResult(labeledReview), target, filters),
    ).toEqual([
      expect.objectContaining({
        seat: '1층 B구역 1열 20번',
        excerpt: '맨눈으로 봤는데 무대 양옆까지 잘 보였어요.',
        performanceMatches: true,
      }),
    ]);
  });

  it('rejects a mismatch between a seat heading and the first-hand account', () => {
    const mismatch = labeledReview.replace(
      '맨눈으로 봤는데',
      '실제로는 22번에 앉아서 봤는데',
    );
    expect(
      matchExternalSeatReviews(toolResult(mismatch), target, filters),
    ).toEqual([]);
  });

  it('does not use a first-hand account after an omitted excerpt', () => {
    const stitched = labeledReview.replace('- 맨눈으로', '...\n\n- 맨눈으로');
    expect(
      matchExternalSeatReviews(toolResult(stitched), target, filters),
    ).toEqual([]);
  });
});

describe('Exa MCP transport', () => {
  afterEach(() => jest.restoreAllMocks());

  it('exchanges MCP messages and calls only the search tool', async () => {
    const methods: string[] = [];
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockImplementation(async (_url, options) => {
        if (options?.method === 'GET')
          return new Response(null, { status: 405 });
        const message = JSON.parse(String(options?.body)) as {
          id?: number;
          method: string;
          params?: unknown;
        };
        methods.push(message.method);
        expect(new Headers(options?.headers).get('x-api-key')).toBe(
          'exa-test-key',
        );
        if (message.method === 'initialize') {
          return Response.json({
            jsonrpc: '2.0',
            id: message.id,
            result: {
              protocolVersion: '2025-11-25',
              capabilities: { tools: {} },
              serverInfo: { name: 'exa', version: 'test' },
            },
          });
        }
        if (message.method === 'notifications/initialized')
          return new Response(null, { status: 202 });
        expect(message.params).toMatchObject({
          name: 'web_search_exa',
          arguments: { query: expect.stringContaining('20번') },
        });
        return Response.json({
          jsonrpc: '2.0',
          id: message.id,
          result: toolResult(passage),
        });
      });
    const service = new ExternalSeatReviewsService(
      new ConfigService({ EXA_API_KEY: 'exa-test-key' }),
    );
    expect(await service.search(target, filters)).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalled();
    expect(methods).toEqual([
      'initialize',
      'notifications/initialized',
      'tools/call',
    ]);
  });

  it('aborts a timed-out request and returns no external evidence', async () => {
    const abort = new AbortController();
    jest.spyOn(AbortSignal, 'timeout').mockReturnValue(abort.signal);
    jest.spyOn(global, 'fetch').mockImplementation((_url, options) => {
      const signal = options?.signal;
      return new Promise((_resolve, reject) => {
        signal?.addEventListener(
          'abort',
          () => reject(signal.reason as Error),
          { once: true },
        );
        abort.abort(new DOMException('deadline', 'TimeoutError'));
      });
    });
    const service = new ExternalSeatReviewsService(
      new ConfigService({ EXA_API_KEY: 'exa-test-key' }),
    );
    await expect(service.search(target, filters)).resolves.toEqual([]);
  });
});
