import { Injectable } from '@nestjs/common';
import { normalizeSearchText as normalize } from '../common/normalize-search-text';
import { ExternalMusicalProduction } from './mcp.types';

const productions: ExternalMusicalProduction[] = [
  {
    musicalTitle: '시카고',
    theaterName: '블루스퀘어 신한카드홀',
    startedOn: '2024-06-07',
    endedOn: '2024-09-29',
    source: 'external-musical-metadata',
    selectionStatus: 'unknown',
    sourceUrl: null,
  },
  {
    musicalTitle: '시카고',
    theaterName: '디큐브 링크아트센터',
    startedOn: '2026-05-01',
    endedOn: '2026-08-31',
    source: 'external-musical-metadata',
    selectionStatus: 'unknown',
    sourceUrl: null,
  },
  {
    musicalTitle: '오페라의 유령',
    theaterName: '블루스퀘어 신한카드홀',
    startedOn: '2023-07-21',
    endedOn: '2023-11-17',
    source: 'external-musical-metadata',
    selectionStatus: 'unknown',
    sourceUrl: null,
  },
];

const aliases: Record<string, string> = {
  chicago: '시카고',
  시카고: '시카고',
  오페라의유령: '오페라의 유령',
  '오페라의 유령': '오페라의 유령',
  phantom: '오페라의 유령',
  phantomoftheopera: '오페라의 유령',
};

function localDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

@Injectable()
export class ExternalMusicalMetadataService {
  lookup(
    query: string | null | undefined,
    referenceDate?: Date | string,
  ): ExternalMusicalProduction | null {
    if (!query) return null;
    const normalized = normalize(query);
    const title = Object.entries(aliases)
      .sort(([a], [b]) => b.length - a.length)
      .find(([alias]) => normalized.includes(normalize(alias)))?.[1];
    if (!title) return null;

    const today =
      typeof referenceDate === 'string'
        ? referenceDate
        : localDate(referenceDate ?? new Date());
    const candidates = productions.filter(
      (item) => item.musicalTitle === title,
    );
    const current = candidates
      .filter(
        (item) =>
          item.startedOn <= today && (!item.endedOn || today <= item.endedOn),
      )
      .sort((a, b) => b.startedOn.localeCompare(a.startedOn))[0];
    if (current) return { ...current, selectionStatus: 'current' };

    const ended = candidates
      .filter((item) => item.endedOn && item.endedOn < today)
      .sort(
        (a, b) =>
          (b.endedOn ?? '').localeCompare(a.endedOn ?? '') ||
          b.startedOn.localeCompare(a.startedOn),
      )[0];
    return ended ? { ...ended, selectionStatus: 'most_recent' } : null;
  }
}
