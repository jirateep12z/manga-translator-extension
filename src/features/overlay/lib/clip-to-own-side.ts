import type { BboxPx } from '@/services/database';
import { NEIGHBOR_TEXT_MAX_OWN_CUT_RATIO } from '../constants/overlay';

type Axis = 'x' | 'y';

type Span = { start_px: number; end_px: number };

function ReadSpan(box_px: BboxPx, axis: Axis): Span {
  return axis === 'x'
    ? { start_px: box_px.x_px, end_px: box_px.x_px + box_px.width_px }
    : { start_px: box_px.y_px, end_px: box_px.y_px + box_px.height_px };
}

function CalculateSpanOverlapPx(first: Span, second: Span): number {
  return (
    Math.min(first.end_px, second.end_px) -
    Math.max(first.start_px, second.start_px)
  );
}

function ReplaceSpan(box_px: BboxPx, axis: Axis, span: Span): BboxPx {
  return axis === 'x'
    ? { ...box_px, x_px: span.start_px, width_px: span.end_px - span.start_px }
    : {
        ...box_px,
        y_px: span.start_px,
        height_px: span.end_px - span.start_px
      };
}

function ReadSeparatingAxis(first_px: BboxPx, second_px: BboxPx): Axis {
  const overlap_x_px = CalculateSpanOverlapPx(
    ReadSpan(first_px, 'x'),
    ReadSpan(second_px, 'x')
  );
  const overlap_y_px = CalculateSpanOverlapPx(
    ReadSpan(first_px, 'y'),
    ReadSpan(second_px, 'y')
  );

  return overlap_x_px <= overlap_y_px ? 'x' : 'y';
}

function ClipAwayFromNeighbor(input: {
  box_px: BboxPx;
  own_box_px: BboxPx;
  neighbor_box_px: BboxPx;
  gap_px: number;
}): BboxPx {
  const { box_px, own_box_px, neighbor_box_px, gap_px } = input;
  const axis = ReadSeparatingAxis(own_box_px, neighbor_box_px);
  const cross_axis: Axis = axis === 'x' ? 'y' : 'x';

  if (
    CalculateSpanOverlapPx(
      ReadSpan(box_px, cross_axis),
      ReadSpan(neighbor_box_px, cross_axis)
    ) <= 0
  ) {
    return box_px;
  }

  const box_span = ReadSpan(box_px, axis);
  const own_span = ReadSpan(own_box_px, axis);
  const neighbor_span = ReadSpan(neighbor_box_px, axis);
  const is_own_first =
    own_span.start_px + own_span.end_px <
    neighbor_span.start_px + neighbor_span.end_px;
  const limit_px = is_own_first
    ? (own_span.end_px + neighbor_span.start_px - gap_px) / 2
    : (neighbor_span.end_px + own_span.start_px + gap_px) / 2;
  const own_cut_px = Math.max(
    0,
    is_own_first ? own_span.end_px - limit_px : limit_px - own_span.start_px
  );
  const max_own_cut_px =
    (own_span.end_px - own_span.start_px) * NEIGHBOR_TEXT_MAX_OWN_CUT_RATIO;

  if (own_cut_px > max_own_cut_px) return box_px;

  const clipped_span: Span = is_own_first
    ? {
        start_px: box_span.start_px,
        end_px: Math.min(box_span.end_px, limit_px)
      }
    : {
        start_px: Math.max(box_span.start_px, limit_px),
        end_px: box_span.end_px
      };

  if (clipped_span.end_px <= clipped_span.start_px) return box_px;

  return ReplaceSpan(box_px, axis, clipped_span);
}

export function ClipToOwnSide(input: {
  box_px: BboxPx;
  own_box_px: BboxPx;
  neighbor_boxes_px: readonly BboxPx[];
  gap_px: number;
}): BboxPx {
  return input.neighbor_boxes_px.reduce(
    (box_px, neighbor_box_px) =>
      ClipAwayFromNeighbor({
        box_px,
        own_box_px: input.own_box_px,
        neighbor_box_px,
        gap_px: input.gap_px
      }),
    input.box_px
  );
}
