import keywords from './agent-keywords.json';
import { normalizeSearchText } from '../common/normalize-search-text';
import type {
  AgentFilters,
  Priority,
  SeatCandidate,
  Side,
} from './agent.types';
import type { SeatRecommendationDto } from './dto/seat-recommendation.dto';

export const compact = normalizeSearchText;
export const parseInteger = (value: unknown): number | null => {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).trim();
  return /^\d+$/.test(text) ? Number(text) : null;
};
export const directionLabel = (side: Side | null) =>
  (({
    left: '왼쪽블록',
    center: '중앙블록',
    right: '오른쪽블록',
    side: '사이드블록',
  })[side ?? ''] as string | undefined) ?? '근거 후기 중심';
export function sectionSide(section: string | null | undefined): Side | null {
  const first = section?.[0]?.toUpperCase();
  if (first && 'ADG'.includes(first)) return 'left';
  if (first && 'BEH'.includes(first)) return 'center';
  if (first && 'CF'.includes(first)) return 'right';
  return null;
}

export const asksOp = (question: string) =>
  /오피|(?<![\p{L}\p{N}_])op\s*석?(?![\p{L}\p{N}_])/iu.test(question);
export const asksRange = (question: string) =>
  /몇\s*열까지|어느\s*열까지|어디까지|범위|까지야|까지니/.test(question);
export const asksOneWatch = (question: string) =>
  /자첫자막|자첫|한번만/.test(compact(question));
export const centerCore = (question: string) =>
  /중중블|중앙중블|중블중앙/.test(question);
export const focusContext = (question: string) =>
  Boolean(focusSubject(question)) || /본진|최애|애배|차애/.test(question);
export function focusSubject(question: string): string | null {
  const marker = '(?:본진|최애배역|최애배우|최애캐|최애|애배|차애)';
  const before = new RegExp(
    `(?:^|[\\s,])([가-힣A-Za-z0-9]+?)(?:이|가|은|는)?\\s*${marker}(?:라서|라|이라서|이라|이면|이라면|이고|인데|이라면요|이면요)?`,
  ).exec(question);
  if (before) return before[1];
  const after = new RegExp(
    `(?:^|[\\s,])${marker}(?:은|는|이|가)?\\s+([가-힣A-Za-z0-9]+?)(?=\\s|이면|이라면|이고|인데|,|\\.|\\?|$)`,
  ).exec(question);
  return (
    after?.[1] ??
    /(?:^|[\s,])([가-힣A-Za-z0-9]{2,12})(?:을|를|이|가|은|는)?\s*(?:보러|위주로|중심으로|잡고)/.exec(
      question,
    )?.[1] ??
    null
  );
}
export function detectIntent(question: string): string {
  if (asksOp(question)) return 'op_assessment';
  if (asksRange(question) && /시야방해|시야 방해|시방|가림|난간/.test(question))
    return 'obstruction_range';
  if (/추천|골라|어디|좋은 자리|좋을까/.test(question)) return 'recommendation';
  return /어때|어떰|괜찮|보여|가려|시야|음향|편해/.test(question)
    ? 'assessment'
    : 'recommendation';
}
export const castingQuestion = (question: string) =>
  /캐스팅|캐스트|배역|역할|출연진|최애배우|최애배역|(?:누가|누구|어떤|무슨|어느)\s*(?:배우|캐릭터)|(?:배우|캐릭터).{0,8}(?:누가|누구|어떤|무슨|알려|나와|출연)/.test(
    question,
  );

export function extractFilters(
  request: SeatRecommendationDto,
  theaters: { name: string }[],
  musicals: { name?: string; title?: string }[],
): AgentFilters {
  const question = request.question;
  const findName = (names: string[]) =>
    names.find((name) => compact(question).includes(compact(name))) ?? null;
  const theaterAlias =
    Object.entries(keywords.theaterAliases)
      .sort((a, b) => b[0].length - a[0].length)
      .find(([alias]) => compact(question).includes(compact(alias)))?.[1] ??
    null;
  const priorities = [
    ...new Set([
      ...request.priorities,
      ...Object.entries(keywords.priorityKeywords)
        .filter(([, words]) => words.some((word) => question.includes(word)))
        .map(([priority]) => priority as Priority),
      ...(focusContext(question)
        ? (['expression', 'stageVisibility'] as Priority[])
        : []),
      ...(asksOp(question)
        ? (['lowObstruction', 'stageVisibility'] as Priority[])
        : []),
    ]),
  ];
  const aisle =
    /(?:(사이드\s*블록|사이드\s*통로|사블통|좌블통|중블통|우블통)\s*-?\s*(\d+)|(사블|좌블|중블|우블|왼블|오블)\s*-\s*(\d+))/i.exec(
      question,
    );
  const aisleBlock = aisle ? blockSide(compact(aisle[1] || aisle[3])) : null;
  const side = Object.entries(keywords.sideKeywords).find(
    ([side, words]) =>
      side !== 'side' && words.some((word) => question.includes(word)),
  )?.[0] as Side | undefined;
  let row =
    /(\d+|[A-Z가-힣]+)\s*(열|row)/i.exec(question)?.[1]?.toUpperCase() ?? null;
  if (asksOp(question)) row = 'OP';
  else if (asksRange(question) && row && parseInteger(row) === null) row = null;
  const floor = /(\d+)\s*(층|F)/i.exec(question);
  const budget = /(\d+)\s*(만원|원)/.exec(question);
  return {
    theaterName:
      request.theaterName ||
      findName(theaters.map((theater) => theater.name)) ||
      theaterAlias,
    musicalTitle:
      request.musicalTitle ||
      findName(
        musicals
          .map((musical) => musical.title ?? musical.name ?? '')
          .filter(Boolean),
      ),
    seasonLabel:
      request.seasonLabel ||
      /(\d{2,4}(?:-\d{2,4})?\s*시즌)/.exec(question)?.[1]?.replace(/ /g, '') ||
      null,
    seatFloor: floor
      ? `${floor[1]}${floor[2].toUpperCase() === 'F' ? 'F' : '층'}`
      : null,
    seatSection:
      /([A-Z가-힣0-9]+)\s*(구역|블록|블럭)/i
        .exec(question)?.[1]
        ?.toUpperCase() ?? null,
    seatRow: row,
    seatNumber: /(\d+)\s*(번|number)/i.exec(question)?.[1] ?? null,
    side: centerCore(question) ? 'center' : (side ?? aisleBlock),
    centerCore: centerCore(question),
    aisleBlock,
    aisleOffset: aisle ? Number(aisle[2] || aisle[4]) : null,
    priorities: priorities.length ? priorities : ['view'],
    budget:
      request.budget ??
      (budget ? Number(budget[1]) * (budget[2] === '만원' ? 10000 : 1) : null),
  };
}

function blockSection(block: string) {
  return /^([A-Z])(?:구역|블록|블럭)/i.exec(block)?.[1]?.toUpperCase() ?? null;
}
function blockSide(block: string): Side | null {
  if (['좌블', '좌블통', '좌측', '왼쪽', '왼블'].includes(block)) return 'left';
  if (['중중블', '중블', '중블통', '중앙'].includes(block)) return 'center';
  if (['우블', '우블통', '오른쪽', '오블'].includes(block)) return 'right';
  if (
    [
      '사블',
      '사블통',
      '사이드블록',
      '사이드블록통로석',
      '사이드통로',
      '극싸',
      '극사이드',
      '완전사이드',
    ].includes(block)
  )
    return 'side';
  return sectionSide(blockSection(block));
}
function blockLabel(block: string): string {
  if (['좌블', '좌블통'].includes(block)) return '좌블';
  if (block === '중중블') return block;
  if (['중블', '중블통'].includes(block)) return '중블';
  if (['우블', '우블통'].includes(block)) return '우블';
  if (
    ['사블', '사블통', '사이드블록', '사이드블록통로석', '사이드통로'].includes(
      block,
    )
  )
    return block.includes('통') ? '사블통' : '사블';
  if (['극싸', '극사이드', '완전사이드'].includes(block)) return '극싸';
  return blockSection(block) ? `${blockSection(block)}구역` : block;
}
const candidate = (parts: Partial<SeatCandidate>): SeatCandidate => ({
  label: '선택 좌석',
  floor: null,
  section: null,
  row: null,
  side: null,
  seatNumber: null,
  centerCore: false,
  musicalTitle: null,
  seasonLabel: null,
  ...parts,
});
export function extractCandidates(
  request: SeatRecommendationDto,
): SeatCandidate[] {
  if (request.candidates.length)
    return request.candidates.map((seat) =>
      candidate({
        ...seat,
        section: seat.section ?? null,
        side: sectionSide(seat.section),
        musicalTitle: seat.musicalTitle ?? null,
        seasonLabel: seat.seasonLabel ?? null,
        label: [
          seat.floor,
          seat.section && `${seat.section}구역`,
          `${seat.row}열`,
          `${seat.seatNumber}번`,
        ]
          .filter(Boolean)
          .join(' '),
      }),
    );
  const question = request.question;
  const candidates: SeatCandidate[] = [];
  const floorBlock =
    /(\d+)\s*(층|F)\s*(좌블|중중블|중블|우블|좌측|중앙|오른쪽|왼쪽|[A-Z]+\s*(?:구역|블록|블럭))\s*(\d+)\s*열(?:\s*(\d+)\s*번)?/gi;
  for (const match of question.matchAll(floorBlock)) {
    const block = match[3].replace(/\s+/g, '');
    const floor = `${match[1]}${match[2].toUpperCase() === 'F' ? 'F' : '층'}`;
    candidates.push(
      candidate({
        floor,
        row: match[4],
        seatNumber: match[5] ?? null,
        section: blockSection(block),
        side: blockSide(block),
        centerCore: centerCore(block),
        label: `${floor} ${blockLabel(block)} ${match[4]}열${match[5] ? ` ${match[5]}번` : ''}`,
      }),
    );
  }
  const rowBlock =
    /(\d+)\s*열\s*(사이드\s*블록\s*통로석|사이드\s*블록|사이드\s*통로|극\s*사이드|완전\s*사이드|극싸|사블통|사블|좌블통|중블통|우블통|좌블|중중블|중블|우블|좌측|중앙|오른쪽|왼쪽|[A-Z]+\s*(?:구역|블록|블럭))(?:\s*(\d+)\s*번)?/gi;
  for (const match of question.matchAll(rowBlock)) {
    const block = match[2].replace(/\s+/g, '');
    candidates.push(
      candidate({
        row: match[1],
        seatNumber: match[3] ?? null,
        section: blockSection(block),
        side: blockSide(block),
        centerCore: centerCore(block),
        label: `${match[1]}열 ${blockLabel(block)}${match[3] ? ` ${match[3]}번` : ''}`,
      }),
    );
  }
  for (const match of question.matchAll(
    /(\d+)\s*(층|F)\s*(\d+)\s*열\s*(\d+)\s*번/gi,
  )) {
    const floor = `${match[1]}${match[2].toUpperCase() === 'F' ? 'F' : '층'}`;
    candidates.push(
      candidate({
        floor,
        row: match[3],
        seatNumber: match[4],
        label: `${floor} ${match[3]}열 ${match[4]}번`,
      }),
    );
  }
  if (candidates.length) return candidates;
  if (!/나아|나을까|골라|중에서|vs/i.test(question)) return [];
  if ([...question.matchAll(/\d+\s*(?:층|F)/gi)].length >= 2) {
    for (const match of question.matchAll(
      /(\d+)\s*(층|F)(?:\s*(뒷열|뒤쪽|뒤|앞열|앞쪽|앞|\d+\s*열))?/gi,
    )) {
      const floor = `${match[1]}${match[2].toUpperCase() === 'F' ? 'F' : '층'}`;
      const rowLabel = match[3]?.replace(/\s+/g, '') ?? '';
      candidates.push(
        candidate({
          floor,
          row: /^(\d+)열$/.exec(rowLabel)?.[1] ?? null,
          label: `${floor}${rowLabel ? ` ${rowLabel}` : ''}`,
        }),
      );
    }
    return candidates;
  }
  for (const [label, side, core] of [
    ['왼블', 'left', false],
    ['중중블', 'center', true],
    ['중블', 'center', false],
    ['우블', 'right', false],
  ] as const) {
    if (label === '중블' && centerCore(question)) continue;
    if (
      question.includes(label) ||
      (!core &&
        keywords.sideKeywords[side].some((word) => question.includes(word)))
    ) {
      candidates.push(candidate({ label, side, centerCore: core }));
    }
  }
  return candidates;
}
