import {
  MAX_SURVEY_GAP_RATIO,
  PRELOAD_SCROLL_STEP_RATIO
} from '../constants/page-scanner';
import type {
  LayoutElement,
  PageRegistry,
  PageSpan,
  SurveyLayout,
  VerticalSpan
} from '../types/page-scanner';
import { ListEmptySlots } from './page-layout';
import type { ScrollMetrics } from './scroll-container';

function ReadSpan(
  element: LayoutElement,
  viewport_top_px: number
): VerticalSpan {
  const { top, height } = element.getBoundingClientRect();
  const top_px = top - viewport_top_px;

  return { top_px, bottom_px: top_px + height };
}

export function BuildSurveyLayout(
  registry: PageRegistry,
  viewport_top_px: number
): SurveyLayout {
  const { page_list, pages } = registry;
  const page_spans = pages.flatMap((page): PageSpan[] => {
    const element = page.element ?? page.slot;

    return element?.isConnected
      ? [
          {
            ...ReadSpan(element, viewport_top_px),
            page_id: page.page_id,
            is_attached: page.element !== null,
            has_final_box: page.has_final_box
          }
        ]
      : [];
  });
  const known_slots = pages.flatMap(page =>
    page.slot === null ? [] : [page.slot]
  );

  return {
    page_list_span:
      page_list === null ? null : ReadSpan(page_list, viewport_top_px),
    page_spans: page_spans.sort((left, right) => left.top_px - right.top_px),
    empty_slot_spans: ListEmptySlots(known_slots).map(slot =>
      ReadSpan(slot, viewport_top_px)
    )
  };
}

function ReadVisibleListSpan(
  layout: SurveyLayout,
  viewport_height_px: number
): VerticalSpan | null {
  if (layout.page_list_span === null) return null;

  const top_px = Math.max(0, layout.page_list_span.top_px);
  const bottom_px = Math.min(
    viewport_height_px,
    layout.page_list_span.bottom_px
  );

  return top_px < bottom_px ? { top_px, bottom_px } : null;
}

function IsOverlapping(left: VerticalSpan, right: VerticalSpan): boolean {
  return left.top_px < right.bottom_px && left.bottom_px > right.top_px;
}

export function HasEmptySlotInView(
  layout: SurveyLayout,
  viewport_height_px: number
): boolean {
  const visible_span = ReadVisibleListSpan(layout, viewport_height_px);

  return (
    visible_span !== null &&
    layout.empty_slot_spans.some(span => IsOverlapping(span, visible_span))
  );
}

export function IsStopUncovered(
  layout: SurveyLayout,
  viewport_height_px: number
): boolean {
  const visible_span = ReadVisibleListSpan(layout, viewport_height_px);

  if (visible_span === null) return false;

  if (HasEmptySlotInView(layout, viewport_height_px)) return true;

  const max_gap_px = MAX_SURVEY_GAP_RATIO * viewport_height_px;
  let covered_bottom_px = visible_span.top_px;

  for (const span of layout.page_spans) {
    if (!IsOverlapping(span, visible_span)) continue;

    if (span.top_px - covered_bottom_px > max_gap_px) return true;

    covered_bottom_px = Math.max(covered_bottom_px, span.bottom_px);
  }

  return visible_span.bottom_px - covered_bottom_px > max_gap_px;
}

function FindLastRunPageTopPx(
  layout: SurveyLayout,
  viewport_height_px: number
): number {
  const viewport_span = { top_px: 0, bottom_px: viewport_height_px };
  const max_gap_px = MAX_SURVEY_GAP_RATIO * viewport_height_px;
  const attached_spans = layout.page_spans.filter(span => span.is_attached);
  const first_index = attached_spans.findIndex(span =>
    IsOverlapping(span, viewport_span)
  );

  if (first_index === -1) return 0;

  let last_span = attached_spans[first_index];

  for (const span of attached_spans.slice(first_index + 1)) {
    const between_span = {
      top_px: last_span.bottom_px,
      bottom_px: span.top_px
    };
    const has_wide_gap =
      between_span.bottom_px - between_span.top_px > max_gap_px;
    const has_empty_slot = layout.empty_slot_spans.some(empty_span =>
      IsOverlapping(empty_span, between_span)
    );

    if (has_wide_gap || has_empty_slot || !span.has_final_box) break;

    last_span = span;
  }

  return last_span.top_px;
}

export function FindNextSurveyStopPx(input: {
  layout: SurveyLayout;
  requested_scroll_top_px: number;
  scroll_top_px: number;
  metrics: ScrollMetrics;
}): number | null {
  const { layout, requested_scroll_top_px, scroll_top_px, metrics } = input;
  const { scroll_height_px, client_height_px } = metrics;
  const max_scroll_top_px = scroll_height_px - client_height_px;

  if (requested_scroll_top_px >= max_scroll_top_px) return null;

  const step_px = Math.max(
    1,
    Math.floor(client_height_px * PRELOAD_SCROLL_STEP_RATIO)
  );

  return Math.min(
    max_scroll_top_px,
    Math.max(
      requested_scroll_top_px + step_px,
      scroll_top_px + FindLastRunPageTopPx(layout, client_height_px)
    )
  );
}
