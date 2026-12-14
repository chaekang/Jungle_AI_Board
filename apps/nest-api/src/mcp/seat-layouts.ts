import { SeatLayoutDefinition, SeatSide } from './mcp.types';

const threeSections = ['A', 'B', 'C'];
const threeSides: Record<string, SeatSide> = {
  A: 'left',
  B: 'center',
  C: 'right',
};

function standardLayout(
  canonicalName: string,
  aliases: string[],
  floors: string[],
  seatMapUrl: string,
): SeatLayoutDefinition {
  return {
    canonicalName,
    aliases,
    floors,
    sectionsByFloor: Object.fromEntries(
      floors.map((floor) => [floor, [...threeSections]]),
    ),
    sectionSidesByFloor: Object.fromEntries(
      floors.map((floor) => [floor, { ...threeSides }]),
    ),
    seatMapUrl,
  };
}

const sejongSeatMapUrl =
  'https://www.sejongpac.or.kr/portal/main/contents.do?menuNo=200195';

export const SEAT_LAYOUTS: SeatLayoutDefinition[] = [
  {
    canonicalName: '세종문화회관 대극장',
    aliases: ['세종문화회관', '세종문화회관 대극장', '세종 대극장'],
    floors: ['1층', '2층', '3층'],
    sectionsByFloor: {
      '1층': ['A', 'B', 'C', 'D', 'E'],
      '2층': ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
      '3층': ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
    },
    sectionSidesByFloor: {
      '1층': { ...threeSides, D: 'left', E: 'right' },
      '2층': { ...threeSides, D: 'left', E: 'center', F: 'right', G: 'left' },
      '3층': {
        ...threeSides,
        D: 'left',
        E: 'center',
        F: 'right',
        G: 'left',
        H: 'center',
      },
    },
    seatMapUrl: sejongSeatMapUrl,
  },
  standardLayout(
    '세종문화회관 M씨어터',
    ['세종문화회관 M씨어터', '세종 M씨어터'],
    ['1층', '2층'],
    sejongSeatMapUrl,
  ),
  standardLayout(
    '세종문화회관 S씨어터',
    ['세종문화회관 S씨어터', '세종 S씨어터'],
    ['1층'],
    sejongSeatMapUrl,
  ),
  standardLayout(
    '블루스퀘어 신한카드홀',
    ['블루스퀘어', '블루스퀘어 신한카드홀', '신한카드홀'],
    ['1층', '2층', '3층'],
    'https://www.bluesquare.kr',
  ),
  {
    canonicalName: 'TOM 1관',
    aliases: ['TOM', 'TOM 1관', '티오엠', '티오엠 1관'],
    floors: ['1층', '2층'],
    sectionsByFloor: { '1층': ['A', 'B', 'C', 'D'], '2층': [...threeSections] },
    sectionSidesByFloor: {
      '1층': { A: 'left', B: 'center', C: 'center', D: 'right' },
      '2층': { ...threeSides },
    },
    seatMapUrl: 'https://www.towntom.com',
  },
  standardLayout(
    'TOM 2관',
    ['TOM 2관', '티오엠 2관'],
    ['1층', '2층'],
    'https://www.towntom.com',
  ),
];

export const FALLBACK_LAYOUT: SeatLayoutDefinition = {
  canonicalName: '기본 좌석 메타데이터',
  aliases: ['fallback'],
  floors: ['1층', '2층', '3층'],
  sectionsByFloor: { '1층': [], '2층': [], '3층': [] },
  sectionSidesByFloor: { '1층': {}, '2층': {}, '3층': {} },
  seatMapUrl: null,
};
