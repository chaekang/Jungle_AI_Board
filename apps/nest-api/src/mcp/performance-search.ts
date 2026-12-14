import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { z } from 'zod';

// KOPIS accepts an inclusive range of up to 31 calendar dates.
export const performanceSearchInput = z
  .strictObject({
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    region: z.enum([
      '',
      '11',
      '26',
      '27',
      '28',
      '29',
      '30',
      '31',
      '36',
      '41',
      '43',
      '44',
      '46',
      '47',
      '48',
      '50',
      '51',
      '52',
    ]),
    title: z.string().trim().max(100).optional(),
    page: z.number().int().min(1).default(1),
  })
  .refine(({ startDate, endDate }) => {
    const span = Date.parse(endDate) - Date.parse(startDate);
    return span >= 0 && span < 31 * 86_400_000;
  });

export type PerformanceSearchInput = z.infer<typeof performanceSearchInput>;

export const performanceSearchOutput = z.object({
  performances: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      theaterName: z.string(),
      startDate: z.iso.date(),
      endDate: z.iso.date(),
      sourceUrl: z.url(),
    }),
  ),
  hasNext: z.boolean(),
});

const kopisRow = z.object({
  mt20id: z.string().regex(/^PF\d+$/),
  prfnm: z.string().min(1),
  fcltynm: z.string().min(1),
  prfpdfrom: z.string(),
  prfpdto: z.string(),
});
const pageSize = 12;
const xmlParser = new XMLParser({
  parseTagValue: false,
  isArray: (_, path) => path === 'dbs.db',
});

export async function searchKopis(
  key: string,
  input: PerformanceSearchInput,
  signal: AbortSignal,
): Promise<z.infer<typeof performanceSearchOutput>> {
  const url = new URL('https://kopis.or.kr/openApi/restful/pblprfr');
  url.search = new URLSearchParams({
    service: key,
    stdate: input.startDate.replaceAll('-', ''),
    eddate: input.endDate.replaceAll('-', ''),
    shcate: 'GGGA',
    cpage: String(input.page),
    rows: String(pageSize),
    ...(input.region ? { signgucode: input.region } : {}),
    ...(input.title ? { shprfnm: input.title } : {}),
  }).toString();
  const response = await fetch(url, { signal, redirect: 'error' });
  if (!response.ok) throw new Error('KOPIS request failed');

  const xml = await response.text();
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) {
    throw new Error('Invalid KOPIS response');
  }
  const parsed: unknown = xmlParser.parse(xml);
  const { dbs } = z
    .object({
      dbs: z.union([
        z.literal(''),
        z.strictObject({ db: z.array(kopisRow).optional() }),
      ]),
    })
    .parse(parsed);
  const rows = typeof dbs === 'string' ? [] : (dbs.db ?? []);
  const performances = rows.map((row) => ({
    id: row.mt20id,
    title: row.prfnm,
    theaterName: row.fcltynm,
    startDate: row.prfpdfrom.replaceAll('.', '-'),
    endDate: row.prfpdto.replaceAll('.', '-'),
    sourceUrl: `https://kopis.or.kr/por/db/pblprfr/pblprfrView.do?menuId=MNU_00020&mt20Id=${row.mt20id}`,
  }));

  return performanceSearchOutput.parse({
    performances,
    hasNext: rows.length === pageSize,
  });
}
