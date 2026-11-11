import {
  MAX_PAGES_PER_VIEW,
  MIN_ROW_OVERLAP_RATIO
} from '../constants/page-scanner';
import type { PageSpan, VerticalSpan } from '../types/page-scanner';

function ListAttachedSpans(page_spans: readonly PageSpan[]): PageSpan[] {
  return page_spans.filter(span => span.is_attached);
}

function ListSizedSpans(page_spans: readonly PageSpan[]): PageSpan[] {
  return ListAttachedSpans(page_spans).filter(
    span => span.bottom_px > span.top_px
  );
}

function IsInSameRow(left: VerticalSpan, right: VerticalSpan): boolean {
  const overlap_px =
    Math.min(left.bottom_px, right.bottom_px) -
    Math.max(left.top_px, right.top_px);
  const smaller_height_px = Math.min(
    left.bottom_px - left.top_px,
    right.bottom_px - right.top_px
  );

  return overlap_px > MIN_ROW_OVERLAP_RATIO * smaller_height_px;
}

function IsSingleRow(sized_spans: readonly PageSpan[]): boolean {
  return (
    sized_spans.length > 1 &&
    sized_spans.every((span, index) =>
      sized_spans
        .slice(index + 1)
        .every(other_span => IsInSameRow(span, other_span))
    )
  );
}

export function IsLongStrip(page_spans: readonly PageSpan[]): boolean {
  const sized_spans = ListSizedSpans(page_spans);

  return sized_spans.length > MAX_PAGES_PER_VIEW && !IsSingleRow(sized_spans);
}

export function IsPagedReader(input: {
  page_spans: readonly PageSpan[];
  is_survey_complete: boolean;
  has_same_pages: boolean;
}): boolean {
  if (IsSingleRow(ListSizedSpans(input.page_spans))) return true;

  const attached_count = ListAttachedSpans(input.page_spans).length;

  return (
    input.is_survey_complete &&
    input.has_same_pages &&
    attached_count > 0 &&
    attached_count <= MAX_PAGES_PER_VIEW
  );
}
