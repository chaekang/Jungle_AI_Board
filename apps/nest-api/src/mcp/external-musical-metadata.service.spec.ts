import { ExternalMusicalMetadataService } from './external-musical-metadata.service';

describe('ExternalMusicalMetadataService', () => {
  const service = new ExternalMusicalMetadataService();

  it('prefers a current production when running', () => {
    expect(
      service.lookup('시카고 보려고 하는데 2층 괜찮을까?', '2026-06-17'),
    ).toMatchObject({
      musicalTitle: '시카고',
      theaterName: '디큐브 링크아트센터',
      startedOn: '2026-05-01',
      endedOn: '2026-08-31',
      selectionStatus: 'current',
    });
  });

  it('falls back to the most recently ended production', () => {
    expect(service.lookup('시카고 2층 시야 어때?', '2026-12-31')).toMatchObject(
      {
        theaterName: '디큐브 링크아트센터',
        selectionStatus: 'most_recent',
      },
    );
    expect(service.lookup('시카고', '2025-01-01')).toMatchObject({
      theaterName: '블루스퀘어 신한카드홀',
      selectionStatus: 'most_recent',
    });
  });

  it.each(['2026-05-01', '2026-08-31'])(
    'includes the opening and closing dates (%s)',
    (date) => {
      expect(service.lookup('시카고', date)?.selectionStatus).toBe('current');
    },
  );

  it.each(['CHICAGO', 'chi cago', '시카고'])(
    'normalizes the alias %s',
    (alias) => {
      expect(service.lookup(alias, '2026-06-17')?.musicalTitle).toBe('시카고');
    },
  );

  it.each(['오페라의유령', '오페라의 유령', 'PHANTOM', 'Phantom of the Opera'])(
    'normalizes the alias %s',
    (alias) => {
      expect(service.lookup(alias, new Date(2023, 7, 1))).toMatchObject({
        musicalTitle: '오페라의 유령',
        selectionStatus: 'current',
      });
    },
  );

  it('returns no production for unknown titles or before the first opening', () => {
    expect(service.lookup('없는 작품', '2026-01-01')).toBeNull();
    expect(service.lookup(null)).toBeNull();
    expect(service.lookup('')).toBeNull();
    expect(service.lookup('시카고', '2024-06-06')).toBeNull();
  });

  it('does not mutate the production fixture when assigning selection status', () => {
    const current = service.lookup('시카고', '2026-06-17');
    if (!current) throw new Error('Expected a production');
    current.theaterName = 'modified';
    expect(service.lookup('시카고', '2026-12-31')?.theaterName).toBe(
      '디큐브 링크아트센터',
    );
  });
});
