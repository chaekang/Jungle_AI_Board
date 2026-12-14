export type Priority =
  | 'view'
  | 'sound'
  | 'comfort'
  | 'expression'
  | 'stageVisibility'
  | 'lowObstruction';
export type Side = 'left' | 'center' | 'right' | 'side';

export type AgentFilters = {
  theaterName: string | null;
  musicalTitle: string | null;
  seasonLabel: string | null;
  seatFloor: string | null;
  seatSection: string | null;
  seatRow: string | null;
  seatNumber: string | null;
  side: Side | null;
  centerCore: boolean;
  aisleBlock: Side | null;
  aisleOffset: number | null;
  priorities: Priority[];
  budget: number | null;
};

export type Review = {
  id: string;
  theater: { name: string };
  musical: { title: string };
  performance: { seasonLabel: string | null } | null;
  seat: { floor: string; section: string | null; row: string; number: string };
  ratings: Record<string, number>;
  tags: { name: string }[];
  content: string;
};

export type EvidenceReview = {
  id: string;
  theaterName: string;
  musicalTitle: string;
  seasonLabel: string | null;
  seat: string;
  ratings: Record<string, number>;
  tags: string[];
  content: string;
};

export type ExternalEvidence = {
  title: string;
  url: string;
  theaterName: string;
  seat: string;
  excerpt: string;
  performanceMatches: boolean;
};

export type SeatRecommendation = {
  recommendation: string;
  officialSection: string | null;
  descriptiveBlock: Side | null;
  direction: string;
  reasons: string[];
  cautions: string[];
  evidenceReviews: EvidenceReview[];
  externalEvidence?: ExternalEvidence[];
  filters: AgentFilters;
  mcpStatus: string;
  ragStatus: string;
  ragAnswer: string | null;
};

export type SeatCandidate = {
  label: string;
  floor: string | null;
  section: string | null;
  row: string | null;
  side: Side | null;
  seatNumber: string | null;
  centerCore: boolean;
  musicalTitle: string | null;
  seasonLabel: string | null;
};

export type ReviewScope = {
  reviews: Review[];
  label: string;
  exactCount: number;
  lookupFailed?: boolean;
};
export type ScoredReview = { review: Review; score: number };
export type CandidateEvaluation = {
  candidate: SeatCandidate;
  filters: AgentFilters;
  searchScope: ReviewScope;
  scored: ScoredReview[];
  evidence: EvidenceReview[];
  score: number;
};
