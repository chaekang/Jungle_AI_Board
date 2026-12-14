import {
  MCP_CACHE_TTL_SECONDS,
  SeatMetadataService,
} from './seat-metadata.service';

describe('SeatMetadataService', () => {
  it('bounds cache entries for arbitrary theater names', () => {
    const service = new SeatMetadataService();
    for (let index = 0; index < 300; index++)
      service.getSeatLayout(`unknown-${index}`);
    expect(service.refreshCache()).toBe(256);
  });
  let service: SeatMetadataService;

  beforeEach(() => {
    service = new SeatMetadataService();
  });

  afterEach(() => jest.restoreAllMocks());

  it('returns the known theater floors, official sections, and AI blocks', () => {
    const layout = service.getSeatLayout('블루스퀘어 신한카드홀');
    expect(layout).toMatchObject({
      status: 'ok',
      canonicalTheaterName: '블루스퀘어 신한카드홀',
      isFallback: false,
      sectionsByFloor: {
        '2층': [
          { value: 'A', label: 'A구역' },
          { value: 'B', label: 'B구역' },
          { value: 'C', label: 'C구역' },
        ],
      },
      sectionSidesByFloor: { '2층': { B: 'center' } },
      aiBlocksByFloor: {
        '2층': [
          { value: 'left', label: '왼쪽블록' },
          { value: 'center', label: '중앙블록' },
          { value: 'right', label: '오른쪽블록' },
        ],
      },
    });
  });

  it('normalizes aliases and preserves exact theater precedence', () => {
    expect(service.getSeatLayout(' tOm  2관 ').canonicalTheaterName).toBe(
      'TOM 2관',
    );
    expect(service.getSeatLayout('세종 M씨어터').canonicalTheaterName).toBe(
      '세종문화회관 M씨어터',
    );
    expect(service.getSeatLayout('티오엠').canonicalTheaterName).toBe(
      'TOM 1관',
    );
    expect(
      service.getSeatLayout('뮤지컬 블루스퀘어 공연').canonicalTheaterName,
    ).toBe('블루스퀘어 신한카드홀');
  });

  it('uses the theater and floor when resolving section sides', () => {
    expect(service.getSectionSide('TOM 1관', '1층', ' d ')).toBe('right');
    expect(service.getSectionSide('세종문화회관 대극장', '1층', 'D')).toBe(
      'left',
    );
    expect(service.getSectionSide('TOM 1관', '1층', 'C')).toBe('center');
    expect(service.getSectionSide('TOM 1관', '2층', 'C')).toBe('right');
    expect(service.getSectionSide('TOM 1관', null, 'D')).toBe('right');
    expect(service.getSectionSide('TOM 1관', '3층', 'D')).toBe('right');
    expect(service.getSectionSide('알 수 없는 극장', '1층', 'D')).toBeNull();
    expect(service.getSectionSide(null, '1층', 'D')).toBeNull();
    expect(service.getSectionSide('TOM 1관', '1층', 'Z')).toBeNull();
  });

  it.each([
    ['블루스퀘어 신한카드홀', true],
    ['알 수 없는 극장', false],
  ])('returns an editable fallback for %s (failure=%s)', (theater, failure) => {
    const layout = service.getSeatLayout(theater, failure);
    expect(layout).toMatchObject({
      theaterName: theater,
      status: 'fallback',
      isFallback: true,
      canonicalTheaterName: '기본 좌석 메타데이터',
      source: 'fallback-seat-metadata',
      sectionsByFloor: { '1층': [], '2층': [], '3층': [] },
      seatMapUrl: null,
    });
    expect(layout.aiBlocksByFloor['1층']).toHaveLength(3);
  });

  it('marks cache hits without changing the original response or fixture data', () => {
    const first = service.getSeatLayout('TOM 1관');
    first.sectionSidesByFloor['1층'].D = 'left';
    const second = service.getSeatLayout('TOM 1관');
    expect(first.cached).toBe(false);
    expect(second.cached).toBe(true);
    expect(second.sectionSidesByFloor['1층'].D).toBe('right');
    expect(service.getSectionSide('TOM 1관', '1층', 'D')).toBe('right');
  });

  it('expires cached metadata after the ten minute TTL', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
    service.getSeatLayout('TOM 1관');
    now.mockReturnValue(1_000 + MCP_CACHE_TTL_SECONDS * 1000);
    expect(service.getSeatLayout('TOM 1관').cached).toBe(true);
    now.mockReturnValue(1_001 + MCP_CACHE_TTL_SECONDS * 1000);
    expect(service.getSeatLayout('TOM 1관').cached).toBe(false);
  });

  it('keeps simulated failures independent and clears all cached keys', () => {
    expect(service.getSeatLayout('TOM 1관').status).toBe('ok');
    expect(service.getSeatLayout('TOM 1관', true).status).toBe('fallback');
    expect(service.refreshCache()).toBe(2);
    expect(service.refreshCache()).toBe(0);
    expect(service.getSeatLayout('TOM 1관').cached).toBe(false);
  });

  it('lists all six supported canonical theater names', () => {
    expect(service.listSupportedTheaters()).toEqual([
      '세종문화회관 대극장',
      '세종문화회관 M씨어터',
      '세종문화회관 S씨어터',
      '블루스퀘어 신한카드홀',
      'TOM 1관',
      'TOM 2관',
    ]);
  });
});
