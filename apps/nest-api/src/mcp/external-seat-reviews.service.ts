import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { z } from 'zod';
import type { AgentFilters, ExternalEvidence } from '../agent/agent.types';
import { normalizeSearchText } from '../common/normalize-search-text';

const exaResults = z.object({
  results: z.array(
    z.object({
      title: z.string().optional(),
      url: z.string(),
      highlights: z.array(z.string()).optional(),
      text: z.string().optional(),
    }),
  ),
});
const seatPattern =
  /(?<!\d)(\d+)\s*(?:층|F)\s*([A-Z0-9가-힣]+?)\s*(?:구역|블록|블럭)\s*(\d+|[A-Z]{1,3})\s*열\s*(\d+)\s*번/giu;
const experience =
  /시야|난간|가렸|가려|보였|안 보|음향|표정|무대|단차|편안|목이|좌석 간격/;
const toolTimeout = 5_000;

export function seatReviewTarget(filters: AgentFilters) {
  const { theaterName, seatFloor, seatSection, seatRow, seatNumber } = filters;
  const floor = /^(\d+)\s*(?:층|F)$/i.exec(seatFloor?.trim() ?? '')?.[1];
  const section = seatSection
    ?.trim()
    .toUpperCase()
    .replace(/\s*(?:구역|블록|블럭)$/, '');
  const row = seatRow
    ?.trim()
    .toUpperCase()
    .replace(/\s*열$/, '');
  if (
    !theaterName ||
    !floor ||
    !section ||
    !row ||
    !seatNumber ||
    !/^\d+$/.test(seatNumber)
  ) {
    return null;
  }
  return { theaterName, floor, section, row, number: seatNumber };
}

type SeatReviewTarget = NonNullable<ReturnType<typeof seatReviewTarget>>;

function readExaResults(
  response: unknown,
): z.infer<typeof exaResults>['results'] {
  const result = z
    .object({
      structuredContent: z.unknown().optional(),
      content: z.unknown().optional(),
    })
    .parse(response);
  const structured = exaResults.safeParse(result.structuredContent);
  if (structured.success) return structured.data.results;
  const blocks = z
    .array(z.object({ type: z.string(), text: z.string().optional() }))
    .parse(result.content);
  const plain = blocks
    .filter(({ type }) => type === 'text')
    .map(({ text }) => text ?? '')
    .join('\n');
  const parts = plain.split(/\r?\n\s*---\s*\r?\n/);
  const results = parts.flatMap((part) => {
    const entry =
      /^Title: ([^\r\n]*)\r?\nURL: ([^\r\n]*)\r?\nPublished: [^\r\n]*\r?\nAuthor: [^\r\n]*\r?\n(?:Highlights:\s*|Text:\s*)([\s\S]+)/m.exec(
        part,
      );
    return entry ? [{ title: entry[1], url: entry[2], text: entry[3] }] : [];
  });
  if (!results.length && !plain.includes('No search results found')) {
    throw new Error('Unrecognized Exa search result');
  }
  return results;
}

function isFirstHand(text: string, seat: RegExpMatchArray) {
  const start = seat.index ?? 0;
  const before = text.slice(Math.max(0, start - 55), start);
  const after = text.slice(start + seat[0].length, start + seat[0].length + 70);
  return (
    /(?:제가|저는|저도|나는|저희가).*(?:앉은|관람한|봤던)\s*(?:자리는|좌석은)\s*$/.test(
      before,
    ) ||
    /^(?:\s*좌석)?\s*(?:에(?:서)?|자리에서)\s*(?:직접\s*)?(?:(?:공연을|뮤지컬을|관극을)\s*)?(?:앉았|관람했|봤|보았)(?:어요|습니다|고|는데|다(?=$|[\s.!?]))/.test(
      after,
    )
  );
}

function namesVenueImmediatelyBefore(
  text: string,
  index: number,
  theaterName: string,
) {
  const prefix = normalizeSearchText(
    text.slice(Math.max(0, index - 100), index),
  );
  const venue = normalizeSearchText(theaterName.normalize('NFKC'));
  const venueIndex = prefix.lastIndexOf(venue);
  return (
    venueIndex >= 0 &&
    /^[)\]〉》·,:-]*(?:(?:의|에서(?:저는|제가)?|저는|제가))?[)\]〉》·,:-]*$/.test(
      prefix.slice(venueIndex + venue.length),
    )
  );
}

function matchingSeats(text: string, target: SeatReviewTarget) {
  // A passage can mention another seat without repeating its whole label.
  if (
    [...text.matchAll(/(\d+)\s*번/g)].some(
      ([, number]) => Number(number) !== Number(target.number),
    )
  )
    return [];

  const seats = [...text.matchAll(seatPattern)];
  return seats.every(
    ([, floor, section, row, number]) =>
      Number(floor) === Number(target.floor) &&
      section.toUpperCase() === target.section &&
      row.toUpperCase() === target.row &&
      Number(number) === Number(target.number),
  )
    ? seats
    : [];
}

function matchLabeledReview(
  source: z.infer<typeof exaResults>['results'][number],
  target: SeatReviewTarget,
) {
  const venue = normalizeSearchText(target.theaterName);
  const title = normalizeSearchText(source.title ?? '');
  if (!title.startsWith(venue) || /비교|vs\.?/i.test(title)) return null;

  // Blog roundups often put the seat, show, and first-hand account on separate
  // list lines. Do not carry observations across another seat or an Exa ellipsis.
  const label =
    /^[ \t]*(?:[-*][ \t]+)?좌석(?:[ \t]*위치)?[ \t]*[:：][ \t]*([^\r\n]+)/gm;
  for (const fragment of [...(source.highlights ?? []), source.text ?? '']) {
    const text = fragment.normalize('NFKC');
    const entries = [...text.matchAll(label)];
    for (const [index, entry] of entries.entries()) {
      if (!matchingSeats(entry[1], target).length) continue;
      const body = text
        .slice((entry.index ?? 0) + entry[0].length, entries[index + 1]?.index)
        .split(/^[ \t]*(?:\.{3,}\s*$|…\s*$|#|(?:공연장|위치)\s*[:：])/m)[0];
      const context = entry[1] + ' ' + body;
      if (!matchingSeats(context, target).length) continue;
      const observation = body
        .split(/\r?\n/)
        .map((line) => line.trim().replace(/^[-*]\s+/, ''))
        .find(
          (line) =>
            experience.test(line) &&
            /봤(?:어요|는데|습니다|고|다(?=$|[.!?\s]))|앉았(?:어요|는데|습니다|고)|관람했(?:어요|는데|습니다|고)|보였(?:어요|습니다|고|다(?=$|[.!?\s]))/.test(
              line,
            ),
        );
      if (observation) return { observation, context };
    }
  }
  return null;
}

export function matchExternalSeatReviews(
  result: Parameters<typeof readExaResults>[0],
  target: SeatReviewTarget,
  filters: Pick<AgentFilters, 'musicalTitle' | 'seasonLabel'>,
): ExternalEvidence[] {
  const evidence = new Map<string, ExternalEvidence>();
  const seatLabel = [
    target.floor + '층',
    target.section + '구역',
    target.row + '열',
    target.number + '번',
  ].join(' ');
  for (const source of readExaResults(result)) {
    if (evidence.size >= 2) break;
    const url = URL.parse(source.url);
    if (
      !url ||
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password
    )
      continue;
    url.hash = '';
    const passages = [
      ...(source.highlights ?? []),
      ...(source.text?.split(/\r?\n\s*\r?\n/) ?? []),
    ];
    let match = matchLabeledReview(source, target);
    for (const passage of match ? [] : passages) {
      const text = passage.normalize('NFKC').replace(/\s+/g, ' ').trim();
      const seat = matchingSeats(text, target).find(
        (entry) =>
          entry.index !== undefined &&
          namesVenueImmediatelyBefore(text, entry.index, target.theaterName) &&
          isFirstHand(text, entry),
      );
      if (!seat) continue;
      const nearby = text.slice(seat.index, (seat.index ?? 0) + 170);
      const observation = nearby
        .split(/(?<=[.!?])\s+/)
        .find((sentence) => experience.test(sentence));
      if (observation) {
        match = { observation, context: text };
        break;
      }
    }
    if (!match) continue;
    const { observation, context } = match;
    const workText = normalizeSearchText(context);
    const performanceMatches = [
      filters.musicalTitle,
      filters.seasonLabel,
    ].every((part) => !part || workText.includes(normalizeSearchText(part)));
    evidence.set(url.href, {
      title: source.title?.trim().slice(0, 150) || url.hostname,
      url: url.href,
      theaterName: target.theaterName,
      seat: seatLabel,
      excerpt:
        observation.length < 170
          ? observation
          : observation.slice(0, 169) + '…',
      performanceMatches,
    });
  }
  return [...evidence.values()];
}

@Injectable()
export class ExternalSeatReviewsService {
  private readonly logger = new Logger(ExternalSeatReviewsService.name);

  constructor(private readonly config: ConfigService) {}

  get enabled() {
    return Boolean(this.config.get<string>('EXA_API_KEY')?.trim());
  }

  async search(target: SeatReviewTarget, filters: AgentFilters) {
    const key = this.config.get<string>('EXA_API_KEY')?.trim();
    if (!key) return [];
    const signal = AbortSignal.timeout(toolTimeout);
    const client = new Client({ name: 'curtaincall-agent', version: '1.0.0' });
    const transport = new StreamableHTTPClientTransport(
      new URL('https://mcp.exa.ai/mcp?tools=web_search_exa'),
      {
        requestInit: { headers: { 'x-api-key': key }, redirect: 'error' },
        fetch: (url, init) => {
          if (new URL(url).origin !== 'https://mcp.exa.ai') {
            throw new Error('Unexpected Exa origin');
          }
          return fetch(url, {
            ...init,
            signal: AbortSignal.any(
              init?.signal ? [signal, init.signal] : [signal],
            ),
          });
        },
      },
    );
    try {
      await client.connect(transport, { signal, timeout: toolTimeout });
      const query = [
        target.theaterName,
        filters.musicalTitle,
        filters.seasonLabel,
        target.floor + '층',
        target.section + '구역',
        target.row + '열',
        target.number + '번',
        '해당 좌석에 직접 앉아서 본 뮤지컬 관람객의 시야 또는 음향 후기',
      ]
        .filter(Boolean)
        .join(' ');
      const result = await client.callTool(
        { name: 'web_search_exa', arguments: { query, numResults: 6 } },
        undefined,
        { signal, timeout: toolTimeout },
      );
      if (result.isError) throw new Error('Exa tool error');
      const evidence = matchExternalSeatReviews(result, target, filters);
      if (!evidence.length)
        this.logger.log('Exa MCP search found no verified seat reviews');
      return evidence;
    } catch {
      this.logger.warn(
        signal.aborted ? 'Exa MCP search timed out' : 'Exa MCP search failed',
      );
      return [];
    } finally {
      await client.close().catch(() => undefined);
    }
  }
}
