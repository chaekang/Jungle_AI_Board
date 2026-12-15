import { getCanonicalTheaterName } from "../reviews/theater-seat-map-index.ts"
import type { PerformanceOption, TheaterOption } from "../reviews/types"

export type SearchCatalog = {
  theaters: TheaterOption[]
  performances: PerformanceOption[]
}

function normalize(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, "")
}

export function searchCatalog(catalog: SearchCatalog, query: string) {
  const keyword = normalize(query)
  if (!keyword) return { theaters: [], performances: [] }

  const theaters = catalog.theaters.flatMap(({ id, name }) => {
    const label = getCanonicalTheaterName(name)

    return [name, label].some((value) => normalize(value).includes(keyword))
      ? [{ id, name: label }]
      : []
  })

  const performances = new Map<string, PerformanceOption>()
  for (const performance of catalog.performances) {
    const { musicalTitle, musicalId, theaterId, displayTitle, seasonLabel } = performance
    const title = displayTitle ?? [seasonLabel, musicalTitle].filter(Boolean).join(" ")

    if ([musicalTitle, title].some((value) => normalize(value).includes(keyword))) {
      // The review link covers every season of this title at this theater.
      performances.set(`${theaterId}:${musicalId}`, performance)
    }
  }

  return {
    theaters,
    performances: [...performances.values()].sort((a, b) =>
      a.musicalTitle.localeCompare(b.musicalTitle, "ko") || a.theaterName.localeCompare(b.theaterName, "ko"),
    ),
  }
}
