import type { OcrLine, OcrReadPageResult } from '@/features/ocr-engine';
import {
  AssembleOcrRegions,
  ComputeSeamStrip,
  IsSeamTriggered,
  ReadOcrLines,
  SelectSeamLines,
  type OcrPageReading,
  type PixelSizePx,
  type SeamStrip
} from '@/features/ocr-reader';
import type { ReadingDirection } from '@/features/settings';
import { FindPageReadingByImageUrl } from '@/features/translation-cache';
import { AppError, ToErrorCode } from '@/lib/app-error';
import type { SeamSide } from '@/lib/stacked-images';
import type { SeamOutcomes } from '@/services/database';
import type { ErrorCode } from '@/types/error-code';
import {
  NO_NEIGHBOR_IMAGES,
  SEAM_SIDES,
  SEAM_STRIP_CACHE_MAX_ENTRIES,
  SEAM_STRIP_CACHE_TTL_MS
} from '../constants/pipeline';
import { IsCaptureReading } from '../lib/capture-reading-key';
import { IsSideExamined } from '../lib/is-side-examined';
import {
  CreateSeamStripCache,
  CreateSeamStripKey
} from '../lib/seam-strip-cache';
import type {
  NeighborImage,
  NeighborImages,
  PageJob,
  SeamNeighbor
} from '../types/pipeline';
import { BuildSeamStripPng, ReadImageSize } from './image-codec.service';
import { FetchImageBytes } from './image-fetch.service';

const SEAM_READ_LOG_EVENT = '[background] seam-read';
const CANCELED_MESSAGE = 'The page was canceled.';

const seam_strip_cache = CreateSeamStripCache<readonly OcrLine[]>({
  max_entries: SEAM_STRIP_CACHE_MAX_ENTRIES,
  ttl_ms: SEAM_STRIP_CACHE_TTL_MS,
  ReadNowMs: () => performance.now()
});

export type SeamPageReading = OcrPageReading & {
  seam_outcomes: SeamOutcomes | undefined;
  neighbor_images: NeighborImages;
};

type SeamReadOutcome =
  'read' | 'not_triggered' | 'skipped_by_neighbor' | 'failed';

type SeamReadLog = {
  side: SeamSide;
  outcome: SeamReadOutcome;
  error_code: ErrorCode | null;
  strip: SeamStrip | null;
  is_strip_reused: boolean;
  dropped_own_line_count: number;
  added_strip_line_count: number;
  duration_ms: number;
};

type StripReading = {
  lines: readonly OcrLine[];
  is_reused: boolean;
  strip: SeamStrip;
  neighbor_image: NeighborImage;
};

type SideReading =
  | { outcome: 'skipped_by_neighbor' | 'not_triggered' | 'failed' }
  | {
      outcome: 'read';
      read_log: SeamReadLog;
      own_lines: OcrLine[];
      strip_lines: OcrLine[];
      neighbor_image: NeighborImage;
    };

type SeamLines = {
  own_lines: readonly OcrLine[];
  strip_lines: readonly OcrLine[];
  seam_outcomes: SeamOutcomes;
  neighbor_images: NeighborImages;
  read_logs: readonly SeamReadLog[];
};

function LogSeamRead(
  job: PageJob,
  entry: SeamReadLog,
  dropped_region_count: number | null
): void {
  console.info(SEAM_READ_LOG_EVENT, {
    series_id: job.series_id,
    chapter_number: job.chapter_number,
    page_index: job.page_index,
    side: entry.side,
    outcome: entry.outcome,
    error_code: entry.error_code,
    strip_width_px: entry.strip?.width_px ?? null,
    strip_height_px: entry.strip?.height_px ?? null,
    is_strip_reused: entry.is_strip_reused,
    dropped_own_line_count: entry.dropped_own_line_count,
    added_strip_line_count: entry.added_strip_line_count,
    dropped_region_count,
    duration_ms: entry.duration_ms
  });
}

function CreateSideLog(
  side: SeamSide,
  outcome: SeamReadOutcome,
  started_at_ms: number,
  error_code: ErrorCode | null = null
): SeamReadLog {
  return {
    side,
    outcome,
    error_code,
    strip: null,
    is_strip_reused: false,
    dropped_own_line_count: 0,
    added_strip_line_count: 0,
    duration_ms: Math.round(performance.now() - started_at_ms)
  };
}

async function IsSideExaminedForJob(
  job: PageJob,
  side: SeamSide,
  neighbor: SeamNeighbor
): Promise<boolean> {
  const neighbor_reading = await FindPageReadingByImageUrl(neighbor.image_url);

  return IsSideExamined({
    side,
    is_retranslation: job.is_retranslation,
    run_started_at_ms: job.run_started_at_ms,
    neighbor_reading,
    is_neighbor_capture_reading:
      neighbor_reading !== undefined &&
      (await IsCaptureReading(neighbor_reading))
  });
}

async function ReadSeamStrip(input: {
  job: PageJob;
  side: SeamSide;
  neighbor: SeamNeighbor;
  page_blob: Blob;
  page_size: PixelSizePx;
  signal: AbortSignal;
}): Promise<StripReading> {
  const neighbor_blob = await FetchImageBytes({
    tab_id: input.job.tab_id,
    image_url: input.neighbor.image_url,
    page_url: input.job.page_url,
    is_referrer_hidden: input.neighbor.is_referrer_hidden,
    signal: input.signal
  });
  const neighbor_size = await ReadImageSize(neighbor_blob);
  const is_page_upper = input.side === 'below';
  const strip = is_page_upper
    ? ComputeSeamStrip(input.page_size, neighbor_size)
    : ComputeSeamStrip(neighbor_size, input.page_size);
  const ReadStrip = async () => {
    const reading = await ReadOcrLines({
      image_blob: await BuildSeamStripPng({
        upper_blob: is_page_upper ? input.page_blob : neighbor_blob,
        lower_blob: is_page_upper ? neighbor_blob : input.page_blob,
        strip
      }),
      signal: input.signal,
      purpose: 'seam_strip'
    });

    return FreezeLines(reading.lines);
  };
  const page_image_url = ReadPageImageUrl(input.job);
  const { result: lines, is_reused } =
    page_image_url === null
      ? { result: await ReadStrip(), is_reused: false }
      : await seam_strip_cache.Read({
          key: CreateSeamStripKey({
            upper_image_url: is_page_upper
              ? page_image_url
              : input.neighbor.image_url,
            lower_image_url: is_page_upper
              ? input.neighbor.image_url
              : page_image_url,
            strip
          }),
          signal: input.signal,
          ReadStrip
        });

  return {
    lines,
    is_reused,
    strip,
    neighbor_image: { blob: neighbor_blob, size: neighbor_size }
  };
}

function FreezeLines(lines: readonly OcrLine[]): readonly OcrLine[] {
  return Object.freeze(
    lines.map(line =>
      Object.freeze({ ...line, bbox_px: Object.freeze({ ...line.bbox_px }) })
    )
  );
}

function ReadPageImageUrl(job: PageJob): string | null {
  return job.image_source.type === 'url' ? job.image_source.image_url : null;
}

function ThrowIfCanceled(signal: AbortSignal): void {
  if (signal.aborted) throw new AppError('CANCELED', CANCELED_MESSAGE);
}

async function ReadSeamSide(input: {
  job: PageJob;
  side: SeamSide;
  neighbor: SeamNeighbor;
  raw_lines: readonly OcrLine[];
  own_lines: readonly OcrLine[];
  page_blob: Blob;
  page_size: PixelSizePx;
  signal: AbortSignal;
}): Promise<SideReading> {
  const { job, side, signal } = input;
  const started_at_ms = performance.now();

  try {
    if (!(await IsSideExaminedForJob(job, side, input.neighbor))) {
      LogSeamRead(
        job,
        CreateSideLog(side, 'skipped_by_neighbor', started_at_ms),
        null
      );

      return { outcome: 'skipped_by_neighbor' };
    }

    if (!IsSeamTriggered(input.raw_lines, side, input.page_size.height_px)) {
      LogSeamRead(
        job,
        CreateSideLog(side, 'not_triggered', started_at_ms),
        null
      );

      return { outcome: 'not_triggered' };
    }

    const strip_reading = await ReadSeamStrip({
      job,
      side,
      neighbor: input.neighbor,
      page_blob: input.page_blob,
      page_size: input.page_size,
      signal
    });
    const selection = SelectSeamLines({
      own_lines: input.own_lines,
      strip_lines: strip_reading.lines,
      strip: strip_reading.strip,
      side,
      page_size: input.page_size
    });

    return {
      outcome: 'read',
      read_log: {
        ...CreateSideLog(side, 'read', started_at_ms),
        strip: strip_reading.strip,
        is_strip_reused: strip_reading.is_reused,
        dropped_own_line_count: selection.dropped_own_line_count,
        added_strip_line_count: selection.strip_lines.length
      },
      own_lines: selection.own_lines,
      strip_lines: selection.strip_lines,
      neighbor_image: strip_reading.neighbor_image
    };
  } catch (error) {
    ThrowIfCanceled(signal);
    LogSeamRead(
      job,
      CreateSideLog(side, 'failed', started_at_ms, ToErrorCode(error)),
      null
    );

    return { outcome: 'failed' };
  }
}

function AddSideReading(
  seam_lines: SeamLines,
  side: SeamSide,
  side_reading: SideReading
): SeamLines {
  if (side_reading.outcome === 'read') {
    return {
      own_lines: side_reading.own_lines,
      strip_lines: [...seam_lines.strip_lines, ...side_reading.strip_lines],
      seam_outcomes: { ...seam_lines.seam_outcomes, [side]: 'read' },
      neighbor_images: {
        ...seam_lines.neighbor_images,
        [side]: side_reading.neighbor_image
      },
      read_logs: [...seam_lines.read_logs, side_reading.read_log]
    };
  }

  if (side_reading.outcome === 'not_triggered') {
    return {
      ...seam_lines,
      seam_outcomes: { ...seam_lines.seam_outcomes, [side]: 'not_triggered' }
    };
  }

  return seam_lines;
}

function AssembleSeamRegions(input: {
  job: PageJob;
  seam_lines: SeamLines;
  reading_direction: ReadingDirection;
  recognizer: OcrReadPageResult['recognizer'];
  page_height_px: number;
}) {
  const { seam_lines } = input;
  const assembly_input = {
    lines: [...seam_lines.own_lines, ...seam_lines.strip_lines],
    reading_direction: input.reading_direction,
    recognizer: input.recognizer
  };
  const assembly = AssembleOcrRegions({
    ...assembly_input,
    owner_page_height_px: input.page_height_px
  });
  const dropped_region_count =
    seam_lines.read_logs.length === 0
      ? 0
      : AssembleOcrRegions(assembly_input).regions.length -
        assembly.regions.length;

  for (const read_log of seam_lines.read_logs) {
    LogSeamRead(input.job, read_log, dropped_region_count);
  }

  return assembly;
}

export async function ReadPageAcrossSeams(input: {
  job: PageJob;
  image_blob: Blob;
  reading_direction: ReadingDirection;
  signal: AbortSignal;
}): Promise<SeamPageReading> {
  const { job, signal } = input;
  const own_reading = await ReadOcrLines({
    image_blob: input.image_blob,
    signal,
    purpose: 'page'
  });
  const page_size: PixelSizePx = {
    width_px: own_reading.width_px,
    height_px: own_reading.height_px
  };
  let seam_lines: SeamLines = {
    own_lines: own_reading.lines,
    strip_lines: [],
    seam_outcomes: {},
    neighbor_images: NO_NEIGHBOR_IMAGES,
    read_logs: []
  };

  for (const side of SEAM_SIDES) {
    const neighbor = job.seam_neighbors[side];

    if (neighbor === null) continue;

    const side_reading = await ReadSeamSide({
      job,
      side,
      neighbor,
      raw_lines: own_reading.lines,
      own_lines: seam_lines.own_lines,
      page_blob: input.image_blob,
      page_size,
      signal
    });

    seam_lines = AddSideReading(seam_lines, side, side_reading);
  }

  const assembly = AssembleSeamRegions({
    job,
    seam_lines,
    reading_direction: input.reading_direction,
    recognizer: own_reading.recognizer,
    page_height_px: page_size.height_px
  });

  return {
    width_px: page_size.width_px,
    height_px: page_size.height_px,
    source_language: assembly.source_language,
    regions: assembly.regions,
    glyph_hints: assembly.glyph_hints,
    model: `${own_reading.detection_model}+${own_reading.recognition_model}`,
    seam_outcomes:
      Object.keys(seam_lines.seam_outcomes).length > 0
        ? seam_lines.seam_outcomes
        : undefined,
    neighbor_images: seam_lines.neighbor_images
  };
}
