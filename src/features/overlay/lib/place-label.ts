import {
  LABEL_FONT_MAX_PX,
  LABEL_FONT_MIN_PX,
  LABEL_FONT_RATIO,
  LABEL_GAP_PX,
  LABEL_HALO_MIN_PX,
  LABEL_HALO_RATIO,
  LABEL_MIN_WIDTH_EM,
  LABEL_NARROW_MIN_WIDTH_EM,
  LABEL_NARROW_WIDTH_RATIO,
  LABEL_RING_COUNT,
  LABEL_RING_STEP_HEIGHT_RATIO,
  LABEL_WIDE_WIDTH_RATIO
} from '../constants/overlay';
import type {
  DocumentRect,
  LabelShape,
  LabelSlot,
  MeasureTextHeight,
  PageBounds
} from '../types/overlay';

// The font size of a label, not rounded.
export function ComputeLabelFontSize(glyph_css_px: number): number {
  return Math.min(
    LABEL_FONT_MAX_PX,
    Math.max(LABEL_FONT_MIN_PX, glyph_css_px * LABEL_FONT_RATIO)
  );
}

export function ComputeLabelHaloWidthPx(font_size_px: number): number {
  return Math.max(LABEL_HALO_MIN_PX, font_size_px * LABEL_HALO_RATIO);
}

function FitTextWidthPx(input: {
  max_width_px: number;
  font_size_px: number;
  MeasureTextHeight: MeasureTextHeight;
}): number {
  const { max_width_px, font_size_px, MeasureTextHeight } = input;
  const max_height_px = MeasureTextHeight(max_width_px, font_size_px);
  let narrowest_px = Math.min(max_width_px, Math.ceil(font_size_px));
  let fitting_px = max_width_px;

  while (narrowest_px < fitting_px) {
    const middle_px = Math.floor((narrowest_px + fitting_px) / 2);

    if (MeasureTextHeight(middle_px, font_size_px) <= max_height_px) {
      fitting_px = middle_px;
    } else {
      narrowest_px = middle_px + 1;
    }
  }

  return fitting_px;
}

function MeasureLabelShape(input: {
  max_width_px: number;
  font_size_px: number;
  MeasureTextHeight: MeasureTextHeight;
}): LabelShape {
  const { max_width_px, font_size_px, MeasureTextHeight } = input;
  const width_px = Math.min(
    max_width_px,
    FitTextWidthPx({ max_width_px, font_size_px, MeasureTextHeight }) +
      2 * ComputeLabelHaloWidthPx(font_size_px)
  );

  return {
    width_px,
    height_px: MeasureTextHeight(width_px, font_size_px),
    font_size_px
  };
}

function ListWidthCapsPx(
  region_rect: DocumentRect,
  bounds: PageBounds,
  font_size_px: number
): number[] {
  const default_cap_px = Math.min(
    bounds.width_px,
    Math.max(region_rect.width_px, LABEL_MIN_WIDTH_EM * font_size_px)
  );

  return [
    default_cap_px,
    Math.min(
      bounds.width_px,
      Math.max(
        LABEL_NARROW_MIN_WIDTH_EM * font_size_px,
        LABEL_NARROW_WIDTH_RATIO * default_cap_px
      )
    ),
    Math.min(bounds.width_px, LABEL_WIDE_WIDTH_RATIO * default_cap_px)
  ];
}

function IsSameShape(first: LabelShape, second: LabelShape): boolean {
  return (
    first.width_px === second.width_px &&
    first.height_px === second.height_px &&
    first.font_size_px === second.font_size_px
  );
}

export function ListLabelShapes(input: {
  region_rect: DocumentRect;
  bounds: PageBounds;
  font_size_px: number;
  MeasureTextHeight: MeasureTextHeight;
}): LabelShape[] {
  const font_sizes_px =
    input.font_size_px > LABEL_FONT_MIN_PX
      ? [input.font_size_px, LABEL_FONT_MIN_PX]
      : [input.font_size_px];
  const shapes = font_sizes_px.flatMap(font_size_px =>
    ListWidthCapsPx(input.region_rect, input.bounds, font_size_px).map(
      max_width_px =>
        MeasureLabelShape({
          max_width_px,
          font_size_px,
          MeasureTextHeight: input.MeasureTextHeight
        })
    )
  );

  return shapes.filter(
    (shape, shape_index) =>
      shapes.findIndex(earlier_shape => IsSameShape(earlier_shape, shape)) ===
      shape_index
  );
}

function CalculateBelowTopPx(
  region_rect: DocumentRect,
  distance_px: number
): number {
  return region_rect.top_px + region_rect.height_px + distance_px;
}

function CalculateAboveTopPx(
  region_rect: DocumentRect,
  label_height_px: number,
  distance_px: number
): number {
  return region_rect.top_px - distance_px - label_height_px;
}

function CalculateInsideTopPx(
  region_rect: DocumentRect,
  label_height_px: number
): number {
  return region_rect.top_px + region_rect.height_px - label_height_px;
}

function ChooseLabelTopPx(
  region_rect: DocumentRect,
  label_height_px: number,
  bounds: PageBounds
): number {
  const below_top_px = CalculateBelowTopPx(region_rect, LABEL_GAP_PX);

  if (below_top_px + label_height_px <= bounds.bottom_px) return below_top_px;

  const above_top_px = CalculateAboveTopPx(
    region_rect,
    label_height_px,
    LABEL_GAP_PX
  );

  if (above_top_px >= bounds.top_px) return above_top_px;

  return CalculateInsideTopPx(region_rect, label_height_px);
}

// Places a label so the lettering stays in view. Rects are in CSS pixels,
// relative to the page's content rect.
export function PlaceLabel(input: {
  region_rect: DocumentRect;
  bounds: PageBounds;
  shape: LabelShape;
}): DocumentRect {
  const { region_rect, bounds, shape } = input;
  const centered_left_px =
    region_rect.left_px + (region_rect.width_px - shape.width_px) / 2;
  const left_px = Math.min(
    bounds.width_px - shape.width_px,
    Math.max(0, centered_left_px)
  );

  return {
    left_px,
    top_px: ChooseLabelTopPx(region_rect, shape.height_px, bounds),
    width_px: shape.width_px,
    height_px: shape.height_px
  };
}

function ClampIntoPage(rect: DocumentRect, bounds: PageBounds): DocumentRect {
  return {
    ...rect,
    left_px: Math.min(
      Math.max(0, bounds.width_px - rect.width_px),
      Math.max(0, rect.left_px)
    ),
    top_px: Math.min(
      Math.max(bounds.top_px, bounds.bottom_px - rect.height_px),
      Math.max(bounds.top_px, rect.top_px)
    )
  };
}

function ListRingRects(
  region_rect: DocumentRect,
  shape: LabelShape,
  distance_px: number
): DocumentRect[] {
  const { width_px, height_px } = shape;
  const centered_left_px =
    region_rect.left_px + (region_rect.width_px - width_px) / 2;
  const below_top_px = CalculateBelowTopPx(region_rect, distance_px);
  const above_top_px = CalculateAboveTopPx(region_rect, height_px, distance_px);
  const beside_top_px =
    region_rect.top_px + (region_rect.height_px - height_px) / 2;
  const half_width_px = width_px / 2;

  return [
    { left_px: centered_left_px, top_px: below_top_px },
    { left_px: centered_left_px, top_px: above_top_px },
    {
      left_px: region_rect.left_px + region_rect.width_px + distance_px,
      top_px: beside_top_px
    },
    {
      left_px: region_rect.left_px - distance_px - width_px,
      top_px: beside_top_px
    },
    { left_px: centered_left_px - half_width_px, top_px: below_top_px },
    { left_px: centered_left_px + half_width_px, top_px: below_top_px },
    { left_px: centered_left_px - half_width_px, top_px: above_top_px },
    { left_px: centered_left_px + half_width_px, top_px: above_top_px }
  ].map(position => ({ ...position, width_px, height_px }));
}

function ReadSlotKey(slot: LabelSlot): string {
  const { left_px, top_px, width_px, height_px } = slot.rect;

  return `${left_px}:${top_px}:${width_px}:${height_px}`;
}

export function ListLabelSlots(input: {
  region_rect: DocumentRect;
  default_rect: DocumentRect;
  bounds: PageBounds;
  shapes: readonly LabelShape[];
}): LabelSlot[] {
  const { region_rect, bounds, shapes } = input;
  const ring_slots = Array.from(
    { length: LABEL_RING_COUNT },
    (_, ring_index) => ring_index
  ).flatMap(ring_index =>
    shapes.flatMap((shape, shape_index) =>
      ListRingRects(
        region_rect,
        shape,
        LABEL_GAP_PX +
          ring_index * LABEL_RING_STEP_HEIGHT_RATIO * shape.height_px
      ).map((rect): LabelSlot => ({
        rect: ClampIntoPage(rect, bounds),
        shape_index
      }))
    )
  );
  const seen_slot_keys = new Set<string>();

  return [{ rect: input.default_rect, shape_index: 0 }, ...ring_slots].filter(
    slot => {
      const slot_key = ReadSlotKey(slot);

      if (seen_slot_keys.has(slot_key)) return false;

      seen_slot_keys.add(slot_key);

      return true;
    }
  );
}
