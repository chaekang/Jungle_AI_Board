import type { RagAnswer } from "../rag/types"

export type AgentPriority =
  | "view"
  | "sound"
  | "comfort"
  | "expression"
  | "stageVisibility"
  | "lowObstruction"

export type AgentFilters = {
  theaterName?: string | null
  musicalTitle?: string | null
  seasonLabel?: string | null
  seatFloor?: string | null
  seatSection?: string | null
  seatRow?: string | null
  seatNumber?: string | null
  side?: "left" | "center" | "right" | "side" | null
  centerCore?: boolean
  priorities: AgentPriority[]
  budget?: number | null
}

export type EvidenceReview = {
  id: string
  theaterName: string
  musicalTitle: string
  seasonLabel?: string | null
  seat: string
  ratings: Record<string, number>
  tags: string[]
  content: string
}

export type SeatRecommendation = {
  recommendation: string
  officialSection?: string | null
  descriptiveBlock?: string | null
  direction: string
  reasons: string[]
  cautions: string[]
  evidenceReviews: EvidenceReview[]
  externalEvidence?: ExternalEvidence[]
  filters: AgentFilters
  mcpStatus: string
  ragStatus: string
  ragAnswer?: string | null
}

export type ExternalEvidence = {
  title: string
  url: string
  theaterName: string
  seat: string
  excerpt: string
  performanceMatches: boolean
}

export type PerformanceSearchInput = {
  startDate: string
  endDate: string
  region: string
  title?: string
  page?: number
}

export type PerformanceSearchResult = {
  performances: {
    id: string
    title: string
    theaterName: string
    startDate: string
    endDate: string
    sourceUrl: string
    reviewTarget: { theaterId: string; musicalId: string | null } | null
  }[]
  hasNext: boolean
}

export type AgentSeatCandidateInput = {
  floor: string
  section?: string | null
  row: string
  seatNumber: string
  musicalTitle?: string
  seasonLabel?: string
}

export type SeatRecommendationInput = {
  question: string
  theaterName?: string
  musicalTitle?: string
  seasonLabel?: string
  priorities?: AgentPriority[]
  candidates?: AgentSeatCandidateInput[]
  budget?: number
  limit?: number
  useRag?: boolean
}

export type RagPanelResult = RagAnswer
