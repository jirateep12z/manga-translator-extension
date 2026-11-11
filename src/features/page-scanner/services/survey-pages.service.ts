import {
  PRELOAD_FRAMES_PER_STOP,
  PRELOAD_MAX_SCROLL_STOPS,
  SURVEY_BUDGET_MS,
  SURVEY_COVER_WAIT_MS
} from '../constants/page-scanner';
import type { ScrollMetrics } from '../lib/scroll-container';
import {
  FindNextSurveyStopPx,
  HasEmptySlotInView,
  IsStopUncovered
} from '../lib/survey-layout';
import type { SurveyLayout, SurveyResult } from '../types/page-scanner';

export type ScrollTarget = {
  ReadScrollTopPx: () => number;
  ReadScrollHeightPx: () => number;
  ReadClientHeightPx: () => number;
  ScrollToPx: (scroll_top_px: number) => void;
};

export type SurveyDependencies = {
  scroll_target: ScrollTarget;
  ReadLayout: () => SurveyLayout;
  ReadNowMs: () => number;
  ShouldContinue: () => boolean;
  WaitForGrowth: (previous_scroll_height_px: number) => Promise<boolean>;
  WaitFrames: (frame_count: number) => Promise<void>;
};

export type SurveyReport = Omit<SurveyResult, 'is_paged_reader'> & {
  has_same_pages: boolean;
  stop_count: number;
  uncovered_stop_count: number;
  duration_ms: number;
};

type VisitedStops = {
  has_reached_end: boolean;
  has_missed_slot: boolean;
  has_same_pages: boolean;
  stop_count: number;
  uncovered_stop_count: number;
};

function ReadMetrics(scroll_target: ScrollTarget): ScrollMetrics {
  return {
    scroll_height_px: scroll_target.ReadScrollHeightPx(),
    client_height_px: scroll_target.ReadClientHeightPx()
  };
}

async function WaitUntilCovered(
  dependencies: SurveyDependencies,
  ReadLayout = dependencies.ReadLayout
): Promise<SurveyLayout> {
  const { scroll_target, ReadNowMs, ShouldContinue, WaitFrames } = dependencies;

  await WaitFrames(PRELOAD_FRAMES_PER_STOP);

  const deadline_ms = ReadNowMs() + SURVEY_COVER_WAIT_MS;
  let layout = ReadLayout();

  while (
    IsStopUncovered(layout, scroll_target.ReadClientHeightPx()) &&
    ReadNowMs() < deadline_ms &&
    ShouldContinue()
  ) {
    await WaitFrames(1);
    layout = ReadLayout();
  }

  return layout;
}

function ReadAttachedPagesKey(layout: SurveyLayout): string {
  return layout.page_spans
    .filter(span => span.is_attached)
    .map(span => span.page_id)
    .sort()
    .join('\n');
}

function ReadAttachedLayout(ReadLayout: () => SurveyLayout): SurveyLayout {
  const layout = ReadLayout();

  return {
    ...layout,
    page_spans: layout.page_spans.filter(span => span.is_attached)
  };
}

async function FindNextStopPx(
  dependencies: SurveyDependencies,
  layout: SurveyLayout,
  stop_px: number
): Promise<number | null> {
  const { scroll_target, WaitForGrowth } = dependencies;
  const metrics = ReadMetrics(scroll_target);
  const FindStopPx = (): number | null =>
    FindNextSurveyStopPx({
      layout,
      requested_scroll_top_px: stop_px,
      scroll_top_px: scroll_target.ReadScrollTopPx(),
      metrics: ReadMetrics(scroll_target)
    });
  const next_stop_px = FindStopPx();

  if (next_stop_px !== null) return next_stop_px;

  return (await WaitForGrowth(metrics.scroll_height_px)) ? FindStopPx() : null;
}

async function VisitStops(
  dependencies: SurveyDependencies,
  deadline_ms: number
): Promise<VisitedStops> {
  const { scroll_target, ReadNowMs, ShouldContinue } = dependencies;
  let next_stop_px: number | null = 0;
  let has_missed_slot = false;
  let first_pages_key: string | null = null;
  let has_same_pages = true;
  let stop_count = 0;
  let uncovered_stop_count = 0;

  while (
    next_stop_px !== null &&
    stop_count < PRELOAD_MAX_SCROLL_STOPS &&
    ReadNowMs() < deadline_ms &&
    ShouldContinue()
  ) {
    scroll_target.ScrollToPx(next_stop_px);
    stop_count++;

    const layout = await WaitUntilCovered(dependencies);
    const viewport_height_px = scroll_target.ReadClientHeightPx();
    const pages_key = ReadAttachedPagesKey(layout);

    first_pages_key ??= pages_key;

    if (pages_key !== first_pages_key) has_same_pages = false;

    if (IsStopUncovered(layout, viewport_height_px)) uncovered_stop_count++;

    if (HasEmptySlotInView(layout, viewport_height_px)) has_missed_slot = true;

    if (!ShouldContinue()) break;

    next_stop_px = await FindNextStopPx(dependencies, layout, next_stop_px);
  }

  return {
    has_reached_end: next_stop_px === null,
    has_missed_slot,
    has_same_pages,
    stop_count,
    uncovered_stop_count
  };
}

export async function SurveyPages(
  dependencies: SurveyDependencies
): Promise<SurveyReport> {
  const { scroll_target, ReadNowMs, ShouldContinue } = dependencies;
  const started_at_ms = ReadNowMs();
  const starting_scroll_top_px = scroll_target.ReadScrollTopPx();
  const { scroll_height_px, client_height_px } = ReadMetrics(scroll_target);
  let visited: VisitedStops = {
    has_reached_end: true,
    has_missed_slot: false,
    has_same_pages: true,
    stop_count: 0,
    uncovered_stop_count: 0
  };

  if (scroll_height_px > client_height_px) {
    try {
      visited = await VisitStops(
        dependencies,
        started_at_ms + SURVEY_BUDGET_MS
      );
    } finally {
      scroll_target.ScrollToPx(starting_scroll_top_px);
    }

    if (ShouldContinue()) {
      await WaitUntilCovered(dependencies, () =>
        ReadAttachedLayout(dependencies.ReadLayout)
      );
    }
  }

  return {
    is_complete: visited.has_reached_end && !visited.has_missed_slot,
    has_uncovered_stops: visited.uncovered_stop_count > 0,
    has_same_pages: visited.has_same_pages,
    stop_count: visited.stop_count,
    uncovered_stop_count: visited.uncovered_stop_count,
    duration_ms: Math.round(ReadNowMs() - started_at_ms)
  };
}
