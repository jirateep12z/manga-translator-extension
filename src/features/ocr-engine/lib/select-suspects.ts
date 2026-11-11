import type { BboxPx } from '@/services/database';
import {
  DROPPED_COMPONENT_MIN_BOX_SCORE,
  DROPPED_COMPONENT_MIN_MAP_PIXEL_COUNT,
  FURIGANA_MIN_THICKNESS_RATIO,
  FUSED_LINE_MAX_THICKNESS_RATIO,
  FUSED_LINE_MIN_THICKNESS_RATIO,
  FUSED_REFERENCE_MIN_THIN_LINE_COUNT,
  SMALL_LETTERING_MAX_THICKNESS_PX,
  SUSPECT_LINE_MAX_THICKNESS_RATIO
} from '../constants/ocr-engine';
import type {
  DetectedLine,
  DroppedComponent,
  Suspects
} from '../types/ocr-engine';

function ReadThicknessPx(box: BboxPx): number {
  return Math.min(box.width_px, box.height_px);
}

function IsVertical(box: BboxPx): boolean {
  return box.height_px > box.width_px;
}

function MeasureBoxGapPx(first: BboxPx, second: BboxPx): number {
  const gap_x_px =
    Math.max(first.x_px, second.x_px) -
    Math.min(first.x_px + first.width_px, second.x_px + second.width_px);
  const gap_y_px =
    Math.max(first.y_px, second.y_px) -
    Math.min(first.y_px + first.height_px, second.y_px + second.height_px);

  return Math.max(0, gap_x_px, gap_y_px);
}

function IsFuriganaLike(
  line_boxes: readonly BboxPx[],
  line_index: number
): boolean {
  const line_box = line_boxes[line_index];

  if (!IsVertical(line_box)) return false;

  const thickness_px = ReadThicknessPx(line_box);

  return line_boxes.some(
    (other_box, other_index) =>
      other_index !== line_index &&
      IsVertical(other_box) &&
      ReadThicknessPx(other_box) >=
        FURIGANA_MIN_THICKNESS_RATIO * thickness_px &&
      MeasureBoxGapPx(line_box, other_box) <= thickness_px
  );
}

function ListThinLineIndices(line_boxes: readonly BboxPx[]): Set<number> {
  const thin_line_indices = new Set<number>();

  for (const [line_index, line_box] of line_boxes.entries()) {
    if (ReadThicknessPx(line_box) >= SMALL_LETTERING_MAX_THICKNESS_PX) continue;
    if (IsFuriganaLike(line_boxes, line_index)) continue;

    thin_line_indices.add(line_index);
  }

  return thin_line_indices;
}

function ReadLowerMedianPx(thicknesses_px: readonly number[]): number | null {
  if (thicknesses_px.length === 0) return null;

  const sorted_thicknesses_px = thicknesses_px.toSorted(
    (left, right) => left - right
  );

  return sorted_thicknesses_px[
    Math.floor((sorted_thicknesses_px.length - 1) / 2)
  ];
}

function IsFusedLooking(
  line_box: BboxPx,
  reference_thickness_px: number | null
): boolean {
  if (reference_thickness_px === null) return false;

  const thickness_px = ReadThicknessPx(line_box);
  const max_thickness_px = Math.max(
    SUSPECT_LINE_MAX_THICKNESS_RATIO * SMALL_LETTERING_MAX_THICKNESS_PX,
    FUSED_LINE_MAX_THICKNESS_RATIO * reference_thickness_px
  );

  return (
    thickness_px >= FUSED_LINE_MIN_THICKNESS_RATIO * reference_thickness_px &&
    thickness_px < max_thickness_px
  );
}

function IsDroppedSuspect(component: DroppedComponent): boolean {
  return (
    component.map_pixel_count >= DROPPED_COMPONENT_MIN_MAP_PIXEL_COUNT &&
    component.box_score >= DROPPED_COMPONENT_MIN_BOX_SCORE
  );
}

export function SelectSuspects(
  lines: readonly DetectedLine[],
  dropped_components: readonly DroppedComponent[]
): Suspects {
  const line_boxes = lines.map(line => line.bbox_px);
  const thin_line_indices = ListThinLineIndices(line_boxes);
  const reference_thickness_px = ReadLowerMedianPx(
    [...thin_line_indices].map(line_index =>
      ReadThicknessPx(line_boxes[line_index])
    )
  );

  return {
    line_boxes: line_boxes.filter(
      (line_box, line_index) =>
        thin_line_indices.has(line_index) ||
        IsFusedLooking(line_box, reference_thickness_px)
    ),
    fused_boxes:
      thin_line_indices.size < FUSED_REFERENCE_MIN_THIN_LINE_COUNT
        ? []
        : line_boxes.filter(line_box =>
            IsFusedLooking(line_box, reference_thickness_px)
          ),
    dropped_boxes: dropped_components
      .filter(IsDroppedSuspect)
      .map(component => component.bbox_px),
    reference_thickness_px
  };
}
