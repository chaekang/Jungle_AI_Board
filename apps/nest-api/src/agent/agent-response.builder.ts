import type {
  AgentFilters,
  CandidateEvaluation,
  EvidenceReview,
  Review,
  ReviewScope,
  Side,
} from './agent.types';
import { hasObstruction } from './agent-evidence';
import {
  asksOneWatch,
  directionLabel,
  focusContext,
  focusSubject,
  parseInteger,
  sectionSide,
} from './agent-query-parser';

export const average = (evidence: EvidenceReview[], key: string) =>
  evidence.length
    ? evidence.reduce((sum, review) => sum + (review.ratings[key] ?? 0), 0) /
      evidence.length
    : 0;
const obstructed = (review: EvidenceReview) =>
  hasObstruction(review.content, review.tags);
const quote = (evaluation: CandidateEvaluation) =>
  `'${evaluation.candidate.label}'`;
const ratingPhrase = (value: number) =>
  value >= 4.5
    ? '좋은 편이에요'
    : value >= 3.8
      ? '괜찮은 편이에요'
      : value >= 3
        ? '무난하지만 아주 탁 트인 느낌까지는 아닐 수 있어요'
        : '아쉬울 가능성이 있어요';

export function toEvidence(review: Review): EvidenceReview {
  const seat = review.seat;
  return {
    id: review.id,
    theaterName: review.theater.name,
    musicalTitle: review.musical.title,
    seasonLabel: review.performance?.seasonLabel ?? null,
    seat: [
      seat.floor,
      seat.section && `${seat.section}구역`,
      seat.row && `${seat.row}열`,
      seat.number && `${seat.number}번`,
    ]
      .filter(Boolean)
      .join(' '),
    ratings: review.ratings,
    tags: review.tags.map((tag) => tag.name).filter(Boolean),
    content: review.content.slice(0, 220),
  };
}

export function buildAnswer(
  intent: string,
  filters: AgentFilters,
  evidence: EvidenceReview[],
  section: string | null,
  block: Side | null,
  scope: ReviewScope,
  question: string,
): string {
  if (intent === 'obstruction_range') {
    const ranges = new Map<string, { min: number; max: number }>();
    for (const review of scope.reviews) {
      const row = parseInteger(review.seat.row),
        floor = review.seat.floor;
      if (!floor || row === null) continue;
      const current = ranges.get(floor);
      ranges.set(floor, {
        min: Math.min(current?.min ?? row, row),
        max: Math.max(current?.max ?? row, row),
      });
    }
    const target = [filters.theaterName, filters.seatFloor]
      .filter(Boolean)
      .join(' ');
    if (!ranges.size)
      return `${target || '해당 조건'}에서는 시야방해가 몇 열까지 있는지 확인할 만한 후기를 찾지 못했습니다.`;
    const theater = filters.theaterName || '해당 극장';
    const floorRange = filters.seatFloor ? ranges.get(filters.seatFloor) : null;
    if (floorRange)
      return `${theater} ${filters.seatFloor}은 시야방해 태그가 ${floorRange.max}열까지 확인됩니다. 이건 ${filters.seatFloor} 전체가 다 방해된다는 뜻이 아니라, 후기에서 난간이나 가림 같은 방해 요소가 기록된 좌석이 ${floorRange.max}열까지 있었다는 의미예요.`;
    const text = [...ranges]
      .sort(([a], [b]) => (parseInteger(a) ?? 0) - (parseInteger(b) ?? 0))
      .map(
        ([floor, range]) => `${floor}은 ${range.min}열부터 ${range.max}열까지`,
      )
      .join(', ');
    return `${theater}은 시야방해 태그가 ${text} 확인됩니다. 전체 좌석이 다 방해된다는 뜻은 아니고, 방해 요소가 기록된 후기가 그 범위까지 있다는 의미예요.`;
  }
  if (intent === 'op_assessment') {
    if (!evidence.length)
      return 'OP석은 무대와 너무 가까운 만큼 가림 변수가 큰 자리라, 정확한 후기가 없으면 추천하기 어렵습니다. 표정 가까움보다 무대 전체와 동선을 안정적으로 보고 싶다면 일반 1층 중앙 쪽을 먼저 보세요.';
    if (
      evidence.some((review) =>
        review.tags.some((tag) => /시야방해|가림/.test(tag)),
      ) ||
      average(evidence, 'view') < 3.5 ||
      average(evidence, 'stageVisibility') < 3.5
    )
      return 'OP석은 이번 조건에서는 추천하기 어렵습니다. 가까워서 표정은 잘 보일 수 있지만, 가림이나 무대 하단/동선 누락 리스크가 커 보여요. 특히 지앤하처럼 무대 전체와 동선을 같이 봐야 하는 극이면 OP보다 일반 1층 중앙 쪽이 더 안전합니다.';
    return 'OP석도 선택지는 될 수 있지만, 표정 가까움을 최우선으로 볼 때만 추천합니다. 가림이 걱정된다면 OP보다 일반 1층 중앙 쪽이 더 안정적입니다.';
  }
  if (intent === 'assessment') {
    const seat =
      [
        filters.theaterName,
        filters.seatFloor,
        filters.seatSection && `${filters.seatSection}구역`,
        filters.seatRow && `${filters.seatRow}열`,
        filters.seatNumber && `${filters.seatNumber}번`,
      ]
        .filter(Boolean)
        .join(' ') || '해당 좌석';
    if (!evidence.length)
      return `${seat}는 아직 참고할 만한 후기가 부족합니다. 층이나 구역 정도로 조금 넓게 물어보면 더 안정적으로 볼 수 있어요.`;
    const parts = [
      `${seat} 시야는 ${ratingPhrase(average(evidence, 'view'))}.`,
    ];
    if (average(evidence, 'expression') < 4)
      parts.push(
        '배우 표정까지 선명하게 보려면 오글은 챙기는 쪽이 안전합니다.',
      );
    if (average(evidence, 'stageVisibility') >= 4)
      parts.push(
        '대신 무대 전체나 장면 전환을 따라가는 쪽은 괜찮게 볼 가능성이 큽니다.',
      );
    if (
      evidence.some((review) =>
        review.tags.some((tag) => tag.includes('시야방해')),
      )
    )
      parts.push(
        '시야방해 언급이 일부 있어서 난간이나 앞사람 영향은 좌석표로 한 번 더 확인하는 게 좋아요.',
      );
    else if (
      evidence.some((review) =>
        review.tags.some((tag) => tag.includes('사이드')),
      )
    )
      parts.push(
        '사이드 시야 언급이 있어서 중앙이 아니라면 시선이 한쪽으로 살짝 쏠릴 수 있습니다.',
      );
    return parts.join(' ');
  }
  const focus = focusSubject(question);
  if (focus) {
    if (!evidence.length)
      return `${focus} 기준으로 좌우 동선이나 시야방해를 판단할 만한 후기가 부족합니다. 배역 동선 질문은 전체 시야 좋은 구역보다 해당 배역이 언급된 후기가 쌓인 좌석을 먼저 확인하는 편이 안전합니다.`;
    const best = evidence.find((review) => !obstructed(review)) ?? evidence[0];
    const focusSection = /([A-Z])구역/.exec(best.seat)?.[1] ?? section;
    const text = [best.content, best.seat, ...best.tags].join(' ');
    let side: Side | null = null;
    if (/왼쪽|좌측|왼블|좌블/.test(text)) side = 'left';
    else if (/오른쪽|우측|우블|오블/.test(text)) side = 'right';
    else if (/중앙|중블|센터/.test(text)) side = 'center';
    side ||= sectionSide(focusSection) || block;
    const target = [
      focusSection && `${focusSection}구역`,
      side && directionLabel(side),
    ]
      .filter(Boolean)
      .join(' ');
    const parts = [
      `${focus} 기준이면 ${target || '근거 후기가 좋은 좌석'} 쪽을 먼저 보세요.`,
    ];
    const sidePhrase =
      side &&
      { left: '왼쪽', center: '중앙', right: '오른쪽', side: null }[side];
    parts.push(
      sidePhrase
        ? `근거 후기에서 ${focus} 동선이 ${sidePhrase}에 자주 붙거나 표정 보기 좋다는 언급이 있어, 전체 중앙값보다 배역 동선을 우선해 잡는 편이 낫습니다.`
        : `근거 후기에서 ${focus} 동선과 표정 체감이 직접 언급된 좌석을 우선했습니다.`,
    );
    const risk = evidence.find(obstructed);
    if (risk)
      parts.push(
        `다만 ${risk.seat}은 시야방해나 가림 언급이 있어 같은 방향 매물이어도 피하는 편이 좋습니다.`,
      );
    return parts.join(' ');
  }
  if (section)
    return `${section}구역 ${directionLabel(block)} 위주로 보는 편이 좋습니다.`;
  if (block)
    return `공식 구역 대신 ${directionLabel(block)} 범위로 잡는 편이 안전합니다.`;
  return evidence.length
    ? '근거 후기의 평점이 높은 좌석 범위부터 확인하는 편이 좋습니다.'
    : '조건에 맞는 후기가 부족해 특정 구역보다 검색 범위를 넓히는 편이 좋습니다.';
}

export function buildComparisonAnswer(
  question: string,
  evaluations: CandidateEvaluation[],
  winner: CandidateEvaluation,
): string {
  const missing = evaluations.filter(
    (evaluation) => !evaluation.searchScope.exactCount,
  );
  if (missing.length)
    return `${missing.map(quote).join(', ')}의 동일 좌석 후기가 없어 아직 우열을 판단할 후기가 부족합니다. 인접 좌석이나 같은 구역 후기는 별도 참고 자료로 볼 수 있지만, 그 후기만으로 선택한 좌석의 장단점을 만들지는 않았습니다.`;
  const others = evaluations.filter(
    (evaluation) => evaluation.candidate.label !== winner.candidate.label,
  );
  const intro = `${evaluations.length === 2 ? '둘 중에서는' : '선택한 좌석 중에서는'} ${quote(winner)}을 추천합니다.`;
  if (
    evaluations.every(
      (evaluation) =>
        evaluation.candidate.floor &&
        !evaluation.candidate.side &&
        !evaluation.candidate.section,
    )
  ) {
    const row = parseInteger(winner.candidate.row);
    const back = winner.candidate.label.includes('뒷열');
    const view =
      back ||
      (average(winner.evidence, 'view') >= 3.8 &&
        average(winner.evidence, 'stageVisibility') >= 4)
        ? '무대 전체와 동선을 안정적으로 보기 좋은 편입니다'
        : average(winner.evidence, 'view') >= 3.8
          ? '시야 자체는 무난한 편입니다'
          : '거리감이나 각도 때문에 세부 표정은 덜 또렷할 수 있습니다';
    const seat =
      row !== null &&
      row <= 3 &&
      !['1층', '1F'].includes(winner.candidate.floor ?? '')
        ? '앞쪽이어도 층이 높아 무대와의 거리감은 남는 자리입니다'
        : back
          ? '앞열감은 덜하지만 한눈에 보기 편한 자리입니다'
          : average(winner.evidence, 'comfort') >= 4
            ? '시야와 착석감의 균형이 괜찮은 편입니다'
            : '가까움보다는 전체 관람 안정성 기준으로 봐야 하는 자리입니다';
    const sound =
      average(winner.evidence, 'sound') >= 4.5
        ? '소리가 객석 안에서 꽉 차게 들릴 가능성이 큽니다'
        : average(winner.evidence, 'sound') >= 3.8
          ? '크게 불리하지 않은 편입니다'
          : '조금 멀게 느껴질 수 있습니다';
    const parts = [
      intro,
      `시야는 ${view}.`,
      `자리는 ${seat}.`,
      `음향은 ${sound}.`,
    ];
    const other = others[0];
    if (other) {
      const tradeoff =
        other.candidate.floor && !['1층', '1F'].includes(other.candidate.floor)
          ? '전체 구도는 보이지만 층이 높아 거리감이 더 있고 음향도 멀게 느껴질 수 있습니다'
          : average(other.evidence, 'view') < 3.5 ||
              average(other.evidence, 'sound') < 3.5
            ? '조건에 따라 시야나 음향에서 아쉬움이 생길 수 있습니다'
            : '장점은 있지만 이번 비교에서는 우선순위가 조금 낮습니다';
      parts.push(`${quote(other)}은 ${tradeoff}.`);
    }
    return parts.join(' ');
  }
  const focus = focusSubject(question);
  let reason: string;
  if (
    winner.candidate.side === 'center' &&
    (asksOneWatch(question) || focusContext(question))
  ) {
    if (focus && asksOneWatch(question))
      reason = `한 번만 볼 예정이고 ${focus}를 중심으로 본다면, 앞열감보다 정면에서 전체 동선과 등장 장면을 놓치지 않는 쪽이 낫습니다.`;
    else if (focus)
      reason = `${focus}를 중심으로 본다면, 가까운 사이드 앞열보다 정면에서 전체 동선과 등장 장면을 안정적으로 보는 쪽이 낫습니다.`;
    else if (asksOneWatch(question))
      reason =
        '한 번만 볼 예정이면 앞열감보다 정면에서 무대 전체와 동선을 안정적으로 보는 쪽이 낫습니다.';
    else
      reason =
        '본진이나 최애를 중심으로 보더라도 사이드 앞열보다 정면에서 전체 동선과 시야 균형을 잡는 쪽이 더 안정적입니다.';
  } else if (
    winner.candidate.row &&
    others.some((other) => other.candidate.row)
  )
    reason =
      '후기 점수와 좌석 위치를 같이 보면 이 후보 쪽의 균형이 더 좋습니다.';
  else if (
    winner.candidate.side &&
    others.some((other) => other.candidate.side)
  )
    reason =
      '양쪽 블록 후기를 따로 비교하면 이쪽이 시야와 동선 면에서 더 안정적입니다.';
  else
    reason =
      '근거 후기의 평점과 좌석 방향 조건을 비교했을 때 이 후보가 더 안정적입니다.';
  return [intro, reason, ...[winner, ...others].map(tradeoffSummary)]
    .join(' ')
    .trim();
}

function tradeoffSummary(evaluation: CandidateEvaluation): string {
  const { candidate } = evaluation;
  const row = parseInteger(candidate.row);
  let advantage = '후기 기준 시야 균형이 괜찮습니다',
    downside = '정확한 위치에 따라 체감 차이가 날 수 있습니다';
  if (candidate.side === 'center') {
    advantage = '정면 시야라 무대 전체와 동선을 안정적으로 보기 좋습니다';
    downside =
      row !== null && row >= 8
        ? '앞열보다 표정 집중감은 덜합니다'
        : '좌석에 따라 가격 대비 가까움은 덜할 수 있습니다';
  } else if (candidate.label.includes('극싸')) {
    advantage = '가장 앞쪽이라 표정과 디테일을 아주 가까이 볼 수 있습니다';
    downside =
      '무대가 넓은 극장에서는 반대편 동선과 전체 구도가 많이 빠질 수 있습니다';
  } else if (candidate.side === 'side') {
    advantage =
      row !== null && row <= 3
        ? '앞열이라 표정이 가깝고 통로석이면 드나들기 편합니다'
        : '사이드블록 특유의 가까운 각도와 통로 접근성이 있습니다';
    downside = '사이드라 반대편 동선이나 무대 하단이 일부 빠질 수 있습니다';
  } else if (candidate.side === 'left' || candidate.side === 'right') {
    advantage =
      row !== null && row <= 5
        ? '앞열감이 있고 배우 표정을 가까이 볼 수 있습니다'
        : '특정 동선이나 배우를 가까운 각도로 볼 수 있습니다';
    downside = '한쪽으로 치우쳐 반대편 장면을 따라가기 불편할 수 있습니다';
  } else if (row !== null) {
    if (row <= 5) advantage = '무대와 배우를 가까이 볼 수 있습니다';
    if (row <= 3)
      downside = '가까운 대신 무대 전체가 한눈에 덜 들어올 수 있습니다';
  }
  const code =
    (candidate.label.trim().at(-1)?.charCodeAt(0) ?? 0) - '가'.charCodeAt(0);
  const particle =
    code >= 0 &&
    code <= '힣'.charCodeAt(0) - '가'.charCodeAt(0) &&
    code % 28 === 0
      ? '는'
      : '은';
  return `${quote(evaluation)}${particle} 장점은 ${advantage}. 단점은 ${downside}.`;
}

export function buildComparisonReasons(
  evaluations: CandidateEvaluation[],
  winner: CandidateEvaluation,
): string[] {
  return [
    `후보 좌석 ${evaluations.length}개를 각각 검색해서 비교했습니다.`,
    evaluations.every((evaluation) => evaluation.searchScope.exactCount > 0)
      ? `${winner.candidate.label}의 후기 평가가 가장 높았습니다.`
      : '동일 좌석 후기가 없는 후보는 점수만으로 우열을 정하지 않았습니다.',
    ...evaluations.map((evaluation) => {
      if (evaluation.searchScope.exactCount)
        return `${evaluation.candidate.label}은 정확히 맞는 후기 ${evaluation.searchScope.exactCount}개를 우선 반영했습니다.`;
      return evaluation.evidence.length
        ? `${evaluation.candidate.label}은 주변 좌석 후기를 보조 근거로 반영했습니다.`
        : `${evaluation.candidate.label}은 참고할 후기 자체가 없습니다.`;
    }),
  ];
}
export function buildReasons(
  filters: AgentFilters,
  evidence: EvidenceReview[],
  section: string | null,
  block: Side | null,
  ragAnswer: string | null,
): string[] {
  const reasons: string[] = [];
  if (filters.theaterName)
    reasons.push(`${filters.theaterName} 후기를 우선 검색했습니다.`);
  if (filters.musicalTitle)
    reasons.push(`${filters.musicalTitle} 후기를 우선 검색했습니다.`);
  if (filters.priorities.length)
    reasons.push(
      `${filters.priorities.join(', ')} 조건을 평점과 태그 정렬에 반영했습니다.`,
    );
  if (section)
    reasons.push(`공식 구역 ${section}를 추천 범위로 사용할 수 있습니다.`);
  else if (block)
    reasons.push(
      `공식 구역이 부족해 설명용 ${directionLabel(block)} 기준으로 안내했습니다.`,
    );
  if (ragAnswer) reasons.push('RAG 답변을 참고 근거로 보강했습니다.');
  reasons.push(`근거 후기 ${evidence.length}개를 함께 반환했습니다.`);
  return reasons;
}
export function buildCautions(
  evidence: EvidenceReview[],
  section: string | null,
): string[] {
  const cautions: string[] = [];
  if (evidence.length < 3)
    cautions.push('근거 후기가 적어 추천 확신도가 높지 않습니다.');
  if (section === null)
    cautions.push('공식 구역이 없거나 부족해 설명용 블록으로만 안내합니다.');
  if (
    evidence.some((review) =>
      review.tags.some((tag) => /시야방해|사이드/.test(tag)),
    )
  )
    cautions.push(
      '일부 근거에 시야방해나 사이드 시야 태그가 있어 예매 전 좌석표를 확인하세요.',
    );
  return cautions.length
    ? cautions
    : ['공연별 무대 연출에 따라 체감이 달라질 수 있습니다.'];
}
