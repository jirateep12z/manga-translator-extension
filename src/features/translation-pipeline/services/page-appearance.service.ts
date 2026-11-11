import {
  AnalyzePageAppearance,
  REGION_APPEARANCE_VERSION,
  type GlyphHint,
  type PageAppearanceResult
} from '@/features/region-appearance';
import { SavePageReadingAppearance } from '@/features/translation-cache';
import { ToErrorCode } from '@/lib/app-error';
import type { PageReadingRecord } from '@/services/database';
import type { ErrorCode } from '@/types/error-code';
import { NO_NEIGHBOR_IMAGES, SEAM_SIDES } from '../constants/pipeline';
import { ShiftRegionsVertically } from '../lib/shift-regions';
import { ListStoredGlyphHints } from '../lib/stored-glyph-hints';
import type { NeighborImages, PageJob } from '../types/pipeline';
import {
  BuildExtendedPagePng,
  ReadImageSize,
  ReadRgbaImage
} from './image-codec.service';
import { FetchImageBytes } from './image-fetch.service';

const REGION_APPEARANCE_LOG_EVENT = '[background] region-appearance';
const CARRIED_OVER_ENCLOSURE_RATIO = 0;

type AppearanceTrigger = 'new_reading' | 'cache_upgrade';
type AppearanceSkipReason = 'size_mismatch' | 'capture_source';

// What the analysis step measured. A step that did not complete is null.
type AnalysisMeasures = {
  scale: number | null;
  decode_ms: number | null;
  analysis_ms: number | null;
};

type AnalysisReport =
  | {
      outcome: 'succeeded';
      result: PageAppearanceResult;
      measures: AnalysisMeasures;
    }
  | {
      outcome: 'skipped';
      skip_reason: AppearanceSkipReason;
      measures: AnalysisMeasures;
    }
  | { outcome: 'failed'; error_code: ErrorCode; measures: AnalysisMeasures };

const NO_MEASURES: AnalysisMeasures = {
  scale: null,
  decode_ms: null,
  analysis_ms: null
};

type AppearanceCounts = {
  closed_count: number;
  textured_count: number;
  display_count: number;
  display_large_count: number;
};

function CountAppearances(result: PageAppearanceResult): AppearanceCounts {
  const appearances = result.regions.flatMap(region =>
    region.appearance ? [region.appearance] : []
  );

  return {
    closed_count: appearances.filter(
      appearance => appearance.frame === 'closed'
    ).length,
    textured_count: appearances.filter(
      appearance => appearance.backdrop === 'textured'
    ).length,
    display_count: appearances.filter(
      appearance => appearance.lettering === 'display'
    ).length,
    display_large_count: appearances.filter(
      appearance => appearance.lettering === 'display_large'
    ).length
  };
}

// One entry for each analysis attempt. It holds counts,
// timings, and codes only, never text, colors, or image data.
function LogRegionAppearance(fields: {
  job: PageJob;
  reading: PageReadingRecord;
  trigger: AppearanceTrigger;
  glyph_hints: readonly GlyphHint[];
  report: AnalysisReport;
  fetch_ms: number | null;
  duration_ms: number;
  is_saved: boolean | null;
}): void {
  const { job, reading, report } = fields;
  const result = report.outcome === 'succeeded' ? report.result : null;
  const counts = result ? CountAppearances(result) : null;

  console.info(REGION_APPEARANCE_LOG_EVENT, {
    series_id: job.series_id,
    chapter_number: job.chapter_number,
    page_index: job.page_index,
    trigger: fields.trigger,
    image_source: job.image_source.type,
    reader: reading.reader,
    region_count: reading.regions.length,
    analyzed_region_count: result?.analyzed_region_count ?? null,
    timed_out_region_count: result?.timed_out_region_count ?? null,
    closed_count: counts?.closed_count ?? null,
    textured_count: counts?.textured_count ?? null,
    display_count: counts?.display_count ?? null,
    display_large_count: counts?.display_large_count ?? null,
    glyph_source:
      fields.glyph_hints.length === 0
        ? 'ink'
        : fields.trigger === 'cache_upgrade'
          ? 'stored'
          : 'ocr_lines',
    scale: report.measures.scale,
    fetch_ms: fields.fetch_ms,
    decode_ms: report.measures.decode_ms,
    analysis_ms: report.measures.analysis_ms,
    duration_ms: fields.duration_ms,
    is_saved: fields.is_saved,
    outcome: report.outcome,
    skip_reason: report.outcome === 'skipped' ? report.skip_reason : null,
    error_code: report.outcome === 'failed' ? report.error_code : null
  });
}

type AnalysisImage = {
  image_blob: Blob;
  offset_top_px: number;
  width_px: number;
  height_px: number;
  is_extended: boolean;
};

async function BuildAnalysisImage(input: {
  reading: PageReadingRecord;
  image_blob: Blob;
  neighbor_images: NeighborImages;
}): Promise<AnalysisImage> {
  const { reading, neighbor_images } = input;
  const page_size = {
    width_px: reading.width_px,
    height_px: reading.height_px
  };

  if (neighbor_images.above === null && neighbor_images.below === null) {
    return {
      image_blob: input.image_blob,
      offset_top_px: 0,
      ...page_size,
      is_extended: false
    };
  }

  return {
    ...(await BuildExtendedPagePng({
      page_blob: input.image_blob,
      page_size,
      above: neighbor_images.above,
      below: neighbor_images.below
    })),
    is_extended: true
  };
}

// Decodes the page and analyzes its regions. A failed decode or analysis is
// reported, not thrown, except CANCELED, which passes on.
async function ReadAndAnalyze(input: {
  reading: PageReadingRecord;
  image_blob: Blob;
  glyph_hints: GlyphHint[];
  neighbor_images: NeighborImages;
  signal: AbortSignal;
}): Promise<AnalysisReport> {
  const { reading } = input;
  let measures = NO_MEASURES;

  try {
    const decode_started_at_ms = performance.now();
    const analysis_image = await BuildAnalysisImage(input);
    const decoded = await ReadRgbaImage(analysis_image.image_blob);

    measures = {
      ...measures,
      scale: decoded.scale,
      decode_ms: Math.round(performance.now() - decode_started_at_ms)
    };

    if (
      decoded.natural_width_px !== analysis_image.width_px ||
      decoded.natural_height_px !== analysis_image.height_px
    ) {
      return { outcome: 'skipped', skip_reason: 'size_mismatch', measures };
    }

    const { offset_top_px } = analysis_image;
    const result = await AnalyzePageAppearance({
      image: decoded.image,
      scale: decoded.scale,
      page_width_px: analysis_image.width_px,
      page_height_px: analysis_image.height_px,
      regions: ShiftRegionsVertically(reading.regions, offset_top_px),
      glyph_hints: input.glyph_hints,
      signal: input.signal,
      ...(analysis_image.is_extended
        ? {
            reference_size_px: {
              width_px: reading.width_px,
              height_px: reading.height_px
            }
          }
        : {})
    });
    const page_result = {
      ...result,
      regions: ShiftRegionsVertically(result.regions, -offset_top_px)
    };

    measures = { ...measures, analysis_ms: Math.round(result.analysis_ms) };

    return { outcome: 'succeeded', result: page_result, measures };
  } catch (error) {
    const error_code = ToErrorCode(error);

    if (error_code === 'CANCELED') throw error;

    return { outcome: 'failed', error_code, measures };
  }
}

// Adds appearance to a reading that was just read, before it is saved.
// The reading is processed for this analysis version even
// when the analysis fails. Rejects only with CANCELED.
export async function AddAppearanceToNewReading(input: {
  job: PageJob;
  reading: PageReadingRecord;
  image_blob: Blob;
  glyph_hints: GlyphHint[];
  neighbor_images: NeighborImages;
  signal: AbortSignal;
}): Promise<PageReadingRecord> {
  const { reading } = input;

  if (reading.regions.length === 0) {
    return { ...reading, appearance_version: REGION_APPEARANCE_VERSION };
  }

  const started_at_ms = performance.now();
  const report = await ReadAndAnalyze(input);

  LogRegionAppearance({
    job: input.job,
    reading,
    trigger: 'new_reading',
    glyph_hints: input.glyph_hints,
    report,
    fetch_ms: null,
    duration_ms: Math.round(performance.now() - started_at_ms),
    is_saved: null
  });

  if (report.outcome === 'succeeded') {
    return {
      ...reading,
      regions: report.result.regions,
      appearance_version: REGION_APPEARANCE_VERSION
    };
  }

  return { ...reading, appearance_version: REGION_APPEARANCE_VERSION };
}

// The bytes for an upgrade: the bytes already in hand, or the page's own
// image fetched by URL. A capture source has neither.
type UpgradeBytes =
  | { status: 'obtained'; image_blob: Blob; fetch_ms: number | null }
  | { status: 'failed'; error_code: ErrorCode }
  | { status: 'capture_source' };

async function ObtainUpgradeBytes(input: {
  job: PageJob;
  image_blob: Blob | null;
  signal: AbortSignal;
}): Promise<UpgradeBytes> {
  if (input.image_blob) {
    return { status: 'obtained', image_blob: input.image_blob, fetch_ms: null };
  }

  const image_source = input.job.image_source;

  if (image_source.type !== 'url') return { status: 'capture_source' };

  const fetch_started_at_ms = performance.now();

  try {
    const image_blob = await FetchImageBytes({
      tab_id: input.job.tab_id,
      image_url: image_source.image_url,
      page_url: input.job.page_url,
      is_referrer_hidden: image_source.is_referrer_hidden,
      signal: input.signal
    });

    return {
      status: 'obtained',
      image_blob,
      fetch_ms: Math.round(performance.now() - fetch_started_at_ms)
    };
  } catch (error) {
    const error_code = ToErrorCode(error);

    if (error_code === 'CANCELED') throw error;

    return { status: 'failed', error_code };
  }
}

async function ObtainUpgradeNeighborImages(input: {
  job: PageJob;
  reading: PageReadingRecord;
  signal: AbortSignal;
}): Promise<NeighborImages> {
  const neighbor_images: NeighborImages = { ...NO_NEIGHBOR_IMAGES };

  for (const side of SEAM_SIDES) {
    const neighbor = input.job.seam_neighbors[side];

    if (input.reading.seam_outcomes?.[side] !== 'read' || neighbor === null) {
      continue;
    }

    try {
      const blob = await FetchImageBytes({
        tab_id: input.job.tab_id,
        image_url: neighbor.image_url,
        page_url: input.job.page_url,
        is_referrer_hidden: neighbor.is_referrer_hidden,
        signal: input.signal
      });

      neighbor_images[side] = { blob, size: await ReadImageSize(blob) };
    } catch (error) {
      if (ToErrorCode(error) === 'CANCELED') throw error;
    }
  }

  return neighbor_images;
}

function CarryOverAppearance(reading: PageReadingRecord): PageReadingRecord {
  return {
    ...reading,
    regions: reading.regions.map(region =>
      region.appearance
        ? {
            ...region,
            appearance: {
              ...region.appearance,
              enclosure_ratio: CARRIED_OVER_ENCLOSURE_RATIO
            }
          }
        : region
    ),
    appearance_version: REGION_APPEARANCE_VERSION
  };
}

// A failed save keeps the page in view; the log reports it.
async function TrySaveReadingAppearance(
  reading: PageReadingRecord,
  options: { is_carried_over: boolean }
): Promise<boolean> {
  try {
    return await SavePageReadingAppearance(reading, options);
  } catch {
    return false;
  }
}

// Upgrades a cached reading without current appearance. It reads the page
// image once more and analyzes it on the device, with no AI call and no OCR
// request. Rejects only with CANCELED, and then saves nothing.
export async function UpgradeCachedReadingAppearance(input: {
  job: PageJob;
  reading: PageReadingRecord;
  image_blob: Blob | null;
  signal: AbortSignal;
}): Promise<PageReadingRecord> {
  const { job, reading } = input;

  if (
    reading.regions.length === 0 ||
    reading.appearance_version === REGION_APPEARANCE_VERSION ||
    reading.source_language === job.target_language
  ) {
    return reading;
  }

  const started_at_ms = performance.now();
  const bytes = await ObtainUpgradeBytes(input);

  if (bytes.status === 'capture_source') {
    LogRegionAppearance({
      job,
      reading,
      trigger: 'cache_upgrade',
      glyph_hints: [],
      report: {
        outcome: 'skipped',
        skip_reason: 'capture_source',
        measures: NO_MEASURES
      },
      fetch_ms: null,
      duration_ms: Math.round(performance.now() - started_at_ms),
      is_saved: null
    });

    return CarryOverAppearance(reading);
  }

  const glyph_hints = ListStoredGlyphHints(reading);
  const report: AnalysisReport =
    bytes.status === 'obtained'
      ? await ReadAndAnalyze({
          reading,
          image_blob: bytes.image_blob,
          glyph_hints,
          neighbor_images: await ObtainUpgradeNeighborImages(input),
          signal: input.signal
        })
      : {
          outcome: 'failed',
          error_code: bytes.error_code,
          measures: NO_MEASURES
        };
  const is_carried_over = report.outcome !== 'succeeded';
  const upgraded_reading = is_carried_over
    ? CarryOverAppearance(reading)
    : {
        ...reading,
        regions: report.result.regions,
        appearance_version: REGION_APPEARANCE_VERSION
      };
  const is_saved = await TrySaveReadingAppearance(upgraded_reading, {
    is_carried_over
  });

  LogRegionAppearance({
    job,
    reading,
    trigger: 'cache_upgrade',
    glyph_hints,
    report,
    fetch_ms: bytes.status === 'obtained' ? bytes.fetch_ms : null,
    duration_ms: Math.round(performance.now() - started_at_ms),
    is_saved
  });

  return upgraded_reading;
}
