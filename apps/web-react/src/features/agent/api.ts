import { agentApiRequest } from "../../shared/agent-api"
import type {
  PerformanceSearchInput,
  PerformanceSearchResult,
  SeatRecommendation,
  SeatRecommendationInput,
} from "./types"

export function askSeatRecommendation(input: SeatRecommendationInput) {
  return agentApiRequest<SeatRecommendation>("/agent/seat-recommendations", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export function searchPerformances(input: PerformanceSearchInput, signal: AbortSignal) {
  return agentApiRequest<PerformanceSearchResult>("/agent/performance-search", {
    method: "POST",
    body: JSON.stringify(input),
    signal,
  })
}
