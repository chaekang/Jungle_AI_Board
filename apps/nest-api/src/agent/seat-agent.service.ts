import { Injectable, Optional } from '@nestjs/common';
import { hasObstruction } from './agent-evidence';
import { MetadataService } from '../metadata/metadata.service';
import { SeatReviewsService } from '../seat-reviews/seat-reviews.service';
import { RagService } from '../rag/rag.service';
import { SeatMetadataService } from '../mcp/seat-metadata.service';
import { ExternalMusicalMetadataService } from '../mcp/external-musical-metadata.service';
import {
  ExternalSeatReviewsService,
  seatReviewTarget,
} from '../mcp/external-seat-reviews.service';
import { SeatReviewQueryDto } from '../seat-reviews/dto/seat-review-query.dto';
import { SeatRecommendationDto } from './dto/seat-recommendation.dto';
import type {
  AgentFilters,
  CandidateEvaluation,
  EvidenceReview,
  Review,
  ReviewScope,
  ScoredReview,
  SeatCandidate,
  SeatRecommendation,
  Side,
} from './agent.types';
import {
  asksOneWatch,
  castingQuestion,
  compact,
  detectIntent,
  directionLabel,
  extractCandidates,
  extractFilters,
  focusContext,
  focusSubject,
  parseInteger,
  sectionSide,
} from './agent-query-parser';
import {
  average,
  buildAnswer,
  buildComparisonAnswer,
  buildComparisonReasons,
  buildCautions,
  buildReasons,
  toEvidence,
} from './agent-response.builder';

@Injectable()
export class SeatAgentService {
  constructor(
    private readonly metadata: MetadataService,
    private readonly reviews: SeatReviewsService,
    private readonly rag: RagService,
    private readonly seats: SeatMetadataService,
    private readonly productions: ExternalMusicalMetadataService,
    @Optional() private readonly externalReviews?: ExternalSeatReviewsService,
  ) {}

  async recommend(request: SeatRecommendationDto): Promise<SeatRecommendation> {
    const [theaters, musicals] = await Promise.all([
      this.metadata.getTheaters().catch(() => []),
      this.metadata.getMusicals().catch(() => []),
    ]);
    let filters = extractFilters(request, theaters, musicals);
    const production =
      filters.musicalTitle && filters.theaterName
        ? null
        : this.productions.lookup(
            filters.musicalTitle || request.musicalTitle || request.question,
          );
    if (production && !filters.theaterName)
      filters = {
        ...filters,
        theaterName: production.theaterName,
        musicalTitle: production.musicalTitle,
      };
    const reviewFilters = production
      ? { ...filters, musicalTitle: null }
      : filters;
    const intent = detectIntent(request.question);
    const focus = focusSubject(request.question);
    const mcpStatus = filters.theaterName
      ? this.seats.getSeatLayout(filters.theaterName).status
      : 'not_requested';
    const candidates = extractCandidates(request);
    if (candidates.length >= 2) {
      const performances = new Set(
        candidates
          .filter(
            (candidate) => candidate.musicalTitle || candidate.seasonLabel,
          )
          .map(
            (candidate) =>
              `${candidate.musicalTitle ?? ''}::${candidate.seasonLabel ?? ''}`,
          ),
      );
      if (performances.size > 1 && castingQuestion(request.question))
        return {
          recommendation:
            '선택한 좌석은 같은 극장이지만 서로 다른 공연의 좌석이에요. 이 비교에서는 캐스팅이나 배역 정보를 찾지 못했습니다. 좌석 자체의 시야, 음향, 편안함을 기준으로 물어보시면 공연이 달라도 비교해 드릴게요.',
          officialSection: null,
          descriptiveBlock: null,
          direction: '근거 후기 중심',
          reasons: [],
          cautions: [],
          evidenceReviews: [],
          filters,
          mcpStatus,
          ragStatus: 'skipped',
          ragAnswer: null,
        };
      return this.compare(request, filters, intent, mcpStatus, candidates);
    }

    const scope = await this.loadReviewScope(
      reviewFilters,
      request.limit,
      intent,
    );
    const externalSearch = this.findExternalEvidence(filters, scope);
    let ragStatus = 'skipped';
    let ragAnswer: string | null = null;
    if (request.useRag && !production) {
      try {
        ragAnswer = (await this.askRag(request.question)).answer || null;
        ragStatus = ragAnswer ? 'ok' : 'empty';
      } catch {
        ragStatus = 'fallback';
      }
    }
    const scored = this.scoreReviews(scope.reviews, reviewFilters, focus);
    const evidence = scored
      .slice(0, request.limit)
      .map((item) => toEvidence(item.review));
    const best = scored[0]?.review;
    const officialSection = this.officialSection(scope.reviews, best);
    const block =
      reviewFilters.side ||
      this.reviewSide(best, reviewFilters) ||
      this.sideFor(
        reviewFilters.theaterName,
        reviewFilters.seatFloor,
        officialSection,
      );
    const reasons = buildReasons(
      reviewFilters,
      evidence,
      officialSection,
      block,
      ragAnswer,
    );
    const local = buildAnswer(
      intent,
      reviewFilters,
      evidence,
      officialSection,
      block,
      scope,
      request.question,
    );
    let recommendation =
      ['obstruction_range', 'op_assessment'].includes(intent) || focus
        ? local
        : ragAnswer || local;
    if (production) {
      const current = production.selectionStatus === 'current';
      const basis = current
        ? '현재 공연 중인'
        : '현재 공연 중인 공연장을 찾지 못해 가장 최근 공연장인';
      recommendation = `${production.musicalTitle}에 대한 좌석 후기는 아직 없어, ${basis} ${production.theaterName}의 같은 극장의 다른 뮤지컬 후기를 참고해서 말할게요. ${recommendation}`;
      reasons.unshift(
        `${production.musicalTitle}은 외부 공연 메타데이터로 ${current ? '현재 공연 중인' : '가장 최근 공연장인'} ${production.theaterName} 공연장 정보를 확인했습니다.`,
      );
    }
    const externalEvidence = await externalSearch;
    const matchingEvidence = externalEvidence.filter(
      (review) => review.performanceMatches,
    );
    if (matchingEvidence.length) {
      recommendation = [
        '사이트에 이 좌석의 후기가 없어 외부 관람 후기에서 좌석 경험을 확인했어요.',
        ...matchingEvidence.map((review) => '“' + review.excerpt + '”'),
      ].join('\n');
    }
    return {
      recommendation,
      officialSection,
      descriptiveBlock: block,
      direction: directionLabel(block),
      reasons,
      cautions: buildCautions(evidence, officialSection),
      evidenceReviews: evidence,
      ...(externalEvidence.length ? { externalEvidence } : {}),
      filters,
      mcpStatus,
      ragStatus,
      ragAnswer,
    };
  }

  private async findExternalEvidence(filters: AgentFilters, scope: ReviewScope) {
    if (
      !this.externalReviews?.enabled ||
      scope.exactCount ||
      scope.lookupFailed ||
      scope.label === 'obstruction_range'
    ) return [];
    const target = seatReviewTarget(filters);
    if (!target) return [];

    // The recommendation may have filtered on production or review tags.
    // Check for any public review of the same seat before asking the external service.
    const exactSeat = {
      ...filters,
      musicalTitle: null,
      seasonLabel: null,
      priorities: [],
    };
    const canonicalSeat = {
      ...exactSeat,
      seatFloor: target.floor + '층',
      seatSection: target.section,
      seatRow: target.row,
      seatNumber: target.number.replace(/^0+(?=\d)/, ''),
    };
    const coordinates = ['seatFloor', 'seatSection', 'seatRow', 'seatNumber'] as const;
    const hasDifferentNotation = coordinates.some(
      (coordinate) => exactSeat[coordinate] !== canonicalSeat[coordinate],
    );
    const localChecks = await Promise.all(
      (hasDifferentNotation ? [exactSeat, canonicalSeat] : [exactSeat])
        .map((seat) => this.search(seat, 1)),
    );
    if (localChecks.some((local) => local.failed || local.items.length)) return [];
    return this.externalReviews.search(target, filters);
  }

  private async askRag(question: string) {
    const configuredTimeout = Number(process.env.AGENT_RAG_TIMEOUT_MS);
    const timeoutMs =
      Number.isFinite(configuredTimeout) && configuredTimeout > 0
        ? configuredTimeout
        : 8000;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const error = new Error('Agent RAG deadline exceeded');
        controller.abort(error);
        reject(error);
      }, timeoutMs);
    });
    try {
      return await Promise.race([
        this.rag.ask(question, 10, controller.signal),
        deadline,
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  private sideFor(
    theater: string | null,
    floor: string | null,
    section: string | null,
  ): Side | null {
    return (
      this.seats.getSectionSide(theater, floor, section) || sectionSide(section)
    );
  }
  private reviewSide(
    review: Review | undefined,
    filters: AgentFilters,
  ): Side | null {
    return review
      ? this.sideFor(
          review.theater?.name || filters.theaterName,
          review.seat.floor || filters.seatFloor,
          review.seat.section,
        )
      : null;
  }
  private officialSection(
    reviews: Review[],
    best: Review | undefined,
  ): string | null {
    if (best?.seat.section) return best.seat.section;
    const counts = new Map<string, number>();
    for (const review of reviews)
      if (review.seat.section)
        counts.set(
          review.seat.section,
          (counts.get(review.seat.section) ?? 0) + 1,
        );
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }

  private async search(
    filters: AgentFilters,
    limit: number,
    intent = '',
    page = 1,
    failOnError = false,
  ): Promise<{ items: Review[]; hasNext: boolean; failed?: boolean }> {
    const obstruction = ['obstruction_range', 'op_assessment'].includes(intent);
    const primary = filters.priorities[0];
    const query = Object.assign(new SeatReviewQueryDto(), {
      theater: filters.theaterName ?? undefined,
      musical: filters.musicalTitle ?? undefined,
      seasonLabel: filters.seasonLabel ?? undefined,
      seatFloor: filters.seatFloor ?? undefined,
      seatSection: filters.seatSection ?? undefined,
      seatRow: filters.seatRow ?? undefined,
      seatNumber: filters.seatNumber ?? undefined,
      tag: obstruction ? '시야방해' : undefined,
      hasObstruction: obstruction
        ? true
        : filters.priorities.includes('lowObstruction')
          ? false
          : undefined,
      sort: primary && primary !== 'lowObstruction' ? primary : 'view',
      page,
      limit: Math.max(limit, 10),
    });
    try {
      return await this.reviews.findAll(query);
    } catch (error) {
      if (failOnError) throw error;
      return { items: [], hasNext: false, failed: true };
    }
  }

  async loadReviewScope(
    filters: AgentFilters,
    limit: number,
    intent: string,
    failOnError = false,
  ): Promise<ReviewScope> {
    if (intent === 'obstruction_range') {
      const reviews: Review[] = [];
      for (let page = 1; page <= 25; page++) {
        const result = await this.search(
          { ...filters, seatRow: null, seatNumber: null },
          50,
          intent,
          page,
        );
        reviews.push(...result.items);
        if (!result.hasNext) break;
      }
      return {
        reviews,
        label: 'obstruction_range',
        exactCount: reviews.length,
      };
    }
    const exactResult = await this.search(filters, limit, '', 1, failOnError);
    let exact = exactResult.items;
    exact = this.filterCore(exact, filters);
    exact = this.filterAisle(exact, filters);
    const scope = {
      reviews: exact, label: 'exact', exactCount: exact.length,
      lookupFailed: exactResult.failed,
    };
    if (
      (filters.seatNumber && exact.length) ||
      exact.length >= Math.min(3, limit) ||
      !filters.seatRow
    )
      return scope;
    const broadResult = await this.search(
      { ...filters, seatRow: null, seatNumber: null }, 50, '', 1, failOnError,
    );
    let broad = broadResult.items;
    const lookupFailed = exactResult.failed || broadResult.failed;
    if (!broad.length) return { ...scope, lookupFailed };
    broad = this.filterCore(broad, filters);
    if (filters.aisleOffset !== null) {
      const row = parseInteger(filters.seatRow);
      const nearby = this.filterAisle(broad, filters).filter(
        (review) =>
          row === null ||
          Math.abs((parseInteger(review.seat.row) ?? -1000) - row) === 1,
      );
      return nearby.length
        ? {
            reviews: nearby.slice(0, Math.max(limit, 10)),
            label: 'nearby_aisle_offset',
            exactCount: exact.length,
            lookupFailed,
          }
        : { ...scope, lookupFailed };
    }
    const row = parseInteger(filters.seatRow);
    const nearby =
      row === null
        ? broad
        : broad.filter(
            (review) =>
              Math.abs((parseInteger(review.seat.row) ?? -1000) - row) <= 1,
          );
    return {
      reviews: (nearby.length ? nearby : broad).slice(0, Math.max(limit, 10)),
      label: nearby.length ? 'nearby_row' : 'same_scope',
      exactCount: exact.length,
      lookupFailed,
    };
  }

  private filterCore(reviews: Review[], filters: AgentFilters): Review[] {
    if (!filters.centerCore) return reviews;
    const center = reviews.filter(
      (review) => this.reviewSide(review, filters) === 'center',
    );
    const numbers = center
      .map((review) => parseInteger(review.seat.number))
      .filter((number): number is number => number !== null);
    if (!numbers.length) return reviews;
    const low = Math.min(...numbers),
      high = Math.max(...numbers);
    const count = Math.min(6, high - low + 1);
    const start = Math.max(
      low,
      Math.min(
        Math.floor((low + high) / 2) - Math.floor(count / 2) + 1,
        high - count + 1,
      ),
    );
    const filtered = center.filter((review) => {
      const number = parseInteger(review.seat.number);
      return number !== null && number >= start && number < start + count;
    });
    return filtered.length ? filtered : reviews;
  }

  private filterAisle(reviews: Review[], filters: AgentFilters): Review[] {
    if (filters.aisleOffset === null) return reviews;
    const block = filters.aisleBlock || filters.side;
    if (!block) return [];
    const aliases = {
      side: ['사블', '사블통', '사이드블록', '사이드통로'],
      left: ['좌블', '좌블통', '왼블', '왼쪽'],
      center: ['중블', '중블통', '중앙'],
      right: ['우블', '우블통', '오블', '오른쪽'],
    }[block];
    const patterns = aliases.flatMap((alias) => [
      `${alias}-${filters.aisleOffset}`,
      `${alias}${filters.aisleOffset}`,
      `${alias}에서${filters.aisleOffset}칸`,
      `${alias}기준${filters.aisleOffset}칸`,
    ]);
    return reviews.filter((review) => {
      const tags = compact(review.tags.map((tag) => tag.name).join(' '));
      const precise = aliases.some((alias) =>
        new RegExp(`${alias}(?:통)?-?\\d+`).test(tags),
      );
      const text = precise ? tags : compact(`${review.content} ${tags}`);
      return patterns.some((pattern) => text.includes(pattern));
    });
  }

  private scoreReviews(
    reviews: Review[],
    filters: AgentFilters,
    focus: string | null,
  ): ScoredReview[] {
    return reviews
      .map((review) => {
        let score = filters.priorities.reduce(
          (sum, priority) => sum + (review.ratings[priority] ?? 0) * 2,
          0,
        );
        const tags = review.tags.map((tag) => tag.name);
        const text = compact([review.content, ...tags].join(' '));
        if (/하느님석|하느님|하나님석|하나님|창조주석|창조주/.test(text))
          score -=
            3 + (filters.priorities.includes('expression') || focus ? 4 : 0);
        if (focus) {
          if (text.includes(compact(focus))) score += 4;
          if (/동선|등장|표정|붙|자주/.test(review.content)) score += 1.5;
          if (hasObstruction(review.content, tags)) score -= 3;
        }
        if (
          filters.priorities.includes('lowObstruction') &&
          tags.some((tag) => /시야방해|사이드/.test(tag))
        )
          score -= 4;
        const side = this.reviewSide(review, filters);
        if (
          filters.side &&
          (side === filters.side ||
            (filters.side === 'side' && (side === 'left' || side === 'right')))
        )
          score += 2;
        const target = parseInteger(filters.seatRow),
          row = parseInteger(review.seat.row);
        if (target !== null && row !== null)
          score += Math.max(0, 3 - Math.abs(target - row));
        return { review, score };
      })
      .sort((a, b) => b.score - a.score);
  }

  private async compare(
    request: SeatRecommendationDto,
    base: AgentFilters,
    intent: string,
    mcpStatus: string,
    candidates: SeatCandidate[],
  ): Promise<SeatRecommendation> {
    const evaluations: CandidateEvaluation[] = [];
    for (const candidate of candidates.slice(0, 3)) {
      const filters = {
        ...base,
        musicalTitle: candidate.musicalTitle || base.musicalTitle,
        seasonLabel: candidate.seasonLabel || base.seasonLabel,
        seatFloor: candidate.floor || base.seatFloor,
        seatSection: candidate.section,
        seatRow: candidate.row,
        seatNumber: candidate.seatNumber,
        side: candidate.side || base.side,
        centerCore: candidate.centerCore || base.centerCore,
      };
      const searchScope = await this.loadReviewScope(
        filters,
        request.limit,
        intent,
        true,
      );
      const scored = this.scoreReviews(
        searchScope.reviews,
        filters,
        focusSubject(request.question),
      );
      const evidence = scored
        .slice(0, request.limit)
        .map((item) => toEvidence(item.review));
      let score = scored[0]?.score ?? 0;
      const floorOnly =
        candidate.floor && !candidate.section && !candidate.side;
      if (floorOnly) {
        const weights = {
          view: 2,
          stageVisibility: 1.5,
          sound: 1.5,
          comfort: 0.8,
          expression: 0.5,
        };
        score = Object.entries(weights).reduce(
          (sum, [key, weight]) => sum + average(evidence, key) * weight,
          0,
        );
      } else {
        const wantsCenter =
          asksOneWatch(request.question) || focusContext(request.question);
        if (candidate.side === 'center') score += 1 + (wantsCenter ? 3 : 0);
        else if (wantsCenter) score -= 1;
        const row = parseInteger(candidate.row);
        if (row !== null) score += row <= 5 ? 2 : row <= 10 ? 1.2 : 0.4;
      }
      evaluations.push({
        candidate,
        filters,
        searchScope,
        scored,
        evidence,
        score,
      });
    }
    const ranked = [...evaluations].sort((a, b) => b.score - a.score);
    const winner = ranked[0];
    const best = winner.scored[0]?.review;
    const officialSection = this.officialSection(
      winner.searchScope.reviews,
      best,
    );
    const block =
      winner.candidate.side ||
      winner.filters.side ||
      this.reviewSide(best, winner.filters);
    const evidence: EvidenceReview[] = [];
    const seen = new Set<string>();
    for (const evaluation of ranked)
      for (const review of evaluation.evidence) {
        if (seen.has(review.id) || evidence.length >= request.limit) continue;
        seen.add(review.id);
        evidence.push(review);
      }
    const cautions = buildCautions(evidence, officialSection);
    const missing = evaluations
      .filter((evaluation) => !evaluation.searchScope.exactCount)
      .map((evaluation) => evaluation.candidate.label);
    if (missing.length)
      cautions.unshift(
        `${missing.join(', ')}의 동일 좌석 후기가 없어 비교를 보류했습니다.`,
      );
    const externalEvidence = (await Promise.all(
      evaluations.map(({ filters, searchScope }) => this.findExternalEvidence(filters, searchScope)),
    )).flat();
    const comparisonAnswer = buildComparisonAnswer(
        request.question,
        evaluations,
        winner,
    );
    return {
      recommendation: externalEvidence.length
        ? comparisonAnswer.replace('의 동일 좌석 후기가 없어', '의 사이트 내 동일 좌석 후기가 없어') +
          '\n외부 후기에서 확인한 좌석별 경험은 답변 아래에서 볼 수 있어요.'
        : comparisonAnswer,
      officialSection,
      descriptiveBlock: block,
      direction: directionLabel(block),
      reasons: buildComparisonReasons(evaluations, winner),
      cautions,
      evidenceReviews: evidence,
      ...(externalEvidence.length ? { externalEvidence } : {}),
      filters: winner.filters,
      mcpStatus,
      ragStatus: 'skipped',
      ragAnswer: null,
    };
  }
}
