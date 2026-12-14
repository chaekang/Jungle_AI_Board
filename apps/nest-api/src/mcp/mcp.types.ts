export type SeatSide = 'left' | 'center' | 'right';

export interface SeatOption {
  value: string;
  label: string;
}

export interface SeatLayoutResponse {
  theaterName: string;
  canonicalTheaterName: string;
  source: string;
  status: 'ok' | 'fallback';
  cached: boolean;
  isFallback: boolean;
  updatedAt: string;
  floors: SeatOption[];
  sectionsByFloor: Record<string, SeatOption[]>;
  sectionSidesByFloor: Record<string, Record<string, SeatSide>>;
  aiBlocksByFloor: Record<string, SeatOption[]>;
  seatMapUrl: string | null;
  metadata: {
    externalScope: string[];
    mappingRules: string[];
    cacheTtlSeconds: number;
  };
}

export interface SeatLayoutDefinition {
  canonicalName: string;
  aliases: string[];
  floors: string[];
  sectionsByFloor: Record<string, string[]>;
  sectionSidesByFloor: Record<string, Record<string, SeatSide>>;
  seatMapUrl: string | null;
}

export interface ExternalMusicalProduction {
  musicalTitle: string;
  theaterName: string;
  startedOn: string;
  endedOn: string | null;
  source: string;
  selectionStatus: 'current' | 'most_recent' | 'unknown';
  sourceUrl: string | null;
}
