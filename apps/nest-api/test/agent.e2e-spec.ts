import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { MetadataService } from '../src/metadata/metadata.service';
import { SeatReviewsService } from '../src/seat-reviews/seat-reviews.service';
import { RagService } from '../src/rag/rag.service';
import { SeatRecommendationDto } from '../src/agent/dto/seat-recommendation.dto';
import type { SeatLayoutResponse } from '../src/mcp/mcp.types';

describe('NestJS Agent and MCP HTTP integration', () => {
  let app: INestApplication;
  let server: Parameters<typeof request>[0];
  const findAll = jest.fn(() =>
    Promise.resolve({
      items: [],
      total: 0,
      hasNext: false,
    }),
  );
  const ask = jest.fn(() => Promise.resolve({ answer: '실제 후기 근거 답변' }));

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService)
      .useValue(
        new ConfigService({
          JWT_SECRET: 'agent-integration-test-secret',
          RAG_QUESTION_RATE_LIMIT_MAX_REQUESTS: 20,
          RAG_QUESTION_RATE_LIMIT_WINDOW_MS: 60000,
          KOPIS_API_KEY: 'kopis-test-key',
        }),
      )
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(MetadataService)
      .useValue({
        getTheaters: () => Promise.resolve([{ id: '40', name: '테스트 공연장' }]),
        getMusicals: () => Promise.resolve([]),
        getPerformances: () => Promise.resolve([
          { id: '5', theaterId: '40', musicalId: '3', musicalTitle: '테스트 뮤지컬' },
        ]),
      })
      .overrideProvider(SeatReviewsService)
      .useValue({ findAll })
      .overrideProvider(RagService)
      .useValue({ ask })
      .compile();
    app = module.createNestApplication();
    app.useLogger(false);
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    server = app.getHttpServer() as Parameters<typeof request>[0];
  });
  afterAll(async () => {
    await app.close();
  });

  it('searches musical dates through the internal MCP server and links local reviews', async () => {
    const upstream = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(
      '<dbs><db><mt20id>PF123456</mt20id><prfnm>테스트 뮤지컬</prfnm>' +
      '<fcltynm>테스트 공연장</fcltynm><prfpdfrom>2026.12.10</prfpdfrom>' +
      '<prfpdto>2026.12.31</prfpdto></db></dbs>',
    ));
    try {
      const response = await request(server).post('/agent/performance-search')
        .send({ startDate: '2026-12-14', endDate: '2026-12-20', region: '11' })
        .expect(200);
      expect(response.body).toEqual({
        performances: [{
          id: 'PF123456', title: '테스트 뮤지컬', theaterName: '테스트 공연장',
          startDate: '2026-12-10', endDate: '2026-12-31',
          sourceUrl: 'https://kopis.or.kr/por/db/pblprfr/pblprfrView.do?menuId=MNU_00020&mt20Id=PF123456',
          reviewTarget: { theaterId: '40', musicalId: '3' },
        }],
        hasNext: false,
      });
      const url = new URL(String(upstream.mock.calls[0][0]));
      expect(url.searchParams.get('shcate')).toBe('GGGA');
      expect(url.searchParams.get('signgucode')).toBe('11');
    } finally {
      upstream.mockRestore();
    }
  });

  it('distinguishes invalid periods, empty results, and source failures', async () => {
    const upstream = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('<dbs/>'))
      .mockResolvedValueOnce(new Response('<error>invalid service key</error>'));
    const query = { startDate: '2026-12-01', endDate: '2026-12-31', region: '' };
    try {
      await request(server).post('/agent/performance-search')
        .send({ ...query, endDate: '2027-01-01' }).expect(400);
      await request(server).post('/agent/performance-search').send(query)
        .expect(200, { performances: [], hasNext: false });
      await request(server).post('/agent/performance-search').send(query).expect(503);
      expect(upstream).toHaveBeenCalledTimes(2);
    } finally {
      upstream.mockRestore();
    }
  });

  it('routes recommendation requests through validation and the real service', async () => {
    const response = await request(server)
      .post('/agent/seat-recommendations')
      .send({ question: '블퀘 2층 시야 어때?', useRag: false })
      .expect(200);
    expect(response.body).toMatchObject({
      filters: { theaterName: '블루스퀘어 신한카드홀' },
      mcpStatus: 'ok',
      evidenceReviews: [],
    });
    expect(findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        theater: '블루스퀘어 신한카드홀',
        seatFloor: '2층',
      }),
    );
  });

  it('calls the RAG service in the same process', async () => {
    const response = await request(server)
      .post('/agent/seat-recommendations')
      .send({ question: '좌석 추천해줘' })
      .expect(200);
    expect(response.body).toMatchObject({ ragStatus: 'ok' });
    expect(ask).toHaveBeenCalledWith(
      '좌석 추천해줘',
      10,
      expect.any(AbortSignal),
    );
  });

  it('rejects duplicate candidates and unknown input properties', async () => {
    const dto = new SeatRecommendationDto();
    dto.question = '좌석 비교해줘';
    dto.candidates = [
      { floor: '1층', row: '1', seatNumber: '8' },
      { floor: ' 1층 ', row: '1', seatNumber: '8' },
    ];
    await request(server)
      .post('/agent/seat-recommendations')
      .send(dto)
      .expect(400);
    await request(server)
      .post('/agent/seat-recommendations')
      .send({ question: '좌석 추천해줘', secret: true })
      .expect(400);
  });

  it('keeps search failures distinct from missing evidence', async () => {
    findAll.mockRejectedValueOnce(new Error('search unavailable'));
    await request(server)
      .post('/agent/seat-recommendations')
      .send({
        question: '좌석 비교해줘',
        candidates: [
          { floor: '1층', row: '1', seatNumber: '8' },
          { floor: '1층', row: '1', seatNumber: '9' },
        ],
      })
      .expect(500);
  });

  it('serves layout cache, fallback, productions and demo paths', async () => {
    const path = `/mcp/seat-layouts/${encodeURIComponent('세종문화회관')}`;
    const response = await request(server).get(path).expect(200);
    const layout = response.body as SeatLayoutResponse;
    expect(layout.canonicalTheaterName).toBe('세종문화회관 대극장');
    expect(layout.sectionsByFloor['1층']).toHaveLength(5);
    const cached = await request(server).get(path).expect(200);
    expect(cached.body).toMatchObject({ cached: true });
    const fallback = await request(server)
      .get(`${path}?simulateFailure=true`)
      .expect(200);
    expect(fallback.body).toMatchObject({ isFallback: true });
    await request(server).get(`${path}?simulateFailure=invalid`).expect(400);
    await request(server)
      .get(`/mcp/musical-productions/${encodeURIComponent('시카고')}`)
      .expect(200);
    await request(server).get('/mcp/musical-productions/unknown').expect(404);
    const refresh = await request(server)
      .post('/mcp/cache/refresh')
      .expect(200);
    expect(refresh.body).toMatchObject({ refreshed: true });
    for (const prefix of ['', '/demo']) {
      await request(server).get(`${prefix}/hello`).expect(200);
      await request(server)
        .post(`${prefix}/chat`)
        .send({ message: '안녕' })
        .expect(200, { answer: 'Echo: 안녕' });
    }
  });

  it('enforces the application rate limit on agent requests', async () => {
    let lastStatus = 200;
    for (let index = 0; index < 21; index++) {
      const response = await request(server)
        .post('/agent/seat-recommendations')
        .send({ question: '좌석 추천해줘', useRag: false });
      lastStatus = response.status;
    }
    expect(lastStatus).toBe(429);
  });
});
