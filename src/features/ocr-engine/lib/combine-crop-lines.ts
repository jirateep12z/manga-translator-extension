import type { BboxPx } from '@/services/database';
import {
  FUSED_PART_MIN_LENGTH_RATIO,
  NEAR_SQUARE_LINE_MAX_ASPECT_RATIO,
  STACKED_LINE_MAX_OVERLAP_RATIO,
  TILE_MERGE_MIN_OVERLAP_RATIO
} from '../constants/ocr-engine';
import type { CombinedLines, DetectedLine } from '../types/ocr-engine';
import { ComputeBoxAreaPx, ComputeBoxIntersectionAreaPx } from './box-overlap';

type AcrossExtent = { start_px: number; end_px: number };

function IsHorizontal(box: BboxPx): boolean {
  return box.width_px >= box.height_px;
}

function IsNearSquare(box: BboxPx): boolean {
  return (
    Math.max(box.width_px, box.height_px) <=
    NEAR_SQUARE_LINE_MAX_ASPECT_RATIO * Math.min(box.width_px, box.height_px)
  );
}

function ReadLengthAlongPx(box: BboxPx, is_along_x: boolean): number {
  return is_along_x ? box.width_px : box.height_px;
}

function ReadAcrossExtent(box: BboxPx, is_along_x: boolean): AcrossExtent {
  return is_along_x
    ? { start_px: box.y_px, end_px: box.y_px + box.height_px }
    : { start_px: box.x_px, end_px: box.x_px + box.width_px };
}

function IsCoveredBy(
  crop_box: BboxPx,
  first_box: BboxPx,
  is_along_x: boolean
): boolean {
  return (
    ComputeBoxIntersectionAreaPx(crop_box, first_box) >=
      TILE_MERGE_MIN_OVERLAP_RATIO * ComputeBoxAreaPx(crop_box) &&
    ReadLengthAlongPx(crop_box, is_along_x) >=
      FUSED_PART_MIN_LENGTH_RATIO * ReadLengthAlongPx(first_box, is_along_x)
  );
}

function AreSideBySide(first: AcrossExtent, second: AcrossExtent): boolean {
  const overlap_px =
    Math.min(first.end_px, second.end_px) -
    Math.max(first.start_px, second.start_px);
  const smaller_extent_px = Math.min(
    first.end_px - first.start_px,
    second.end_px - second.start_px
  );

  return overlap_px < STACKED_LINE_MAX_OVERLAP_RATIO * smaller_extent_px;
}

function IsReadAsTwoLinesAlong(
  first_box: BboxPx,
  crop_boxes: readonly BboxPx[],
  is_along_x: boolean
): boolean {
  const covered_extents = crop_boxes
    .filter(crop_box => IsCoveredBy(crop_box, first_box, is_along_x))
    .map(crop_box => ReadAcrossExtent(crop_box, is_along_x));

  return covered_extents.some((extent, extent_index) =>
    covered_extents
      .slice(extent_index + 1)
      .some(other_extent => AreSideBySide(extent, other_extent))
  );
}

function IsReadAsTwoLines(
  first_box: BboxPx,
  crop_boxes: readonly BboxPx[]
): boolean {
  const is_along_x = IsHorizontal(first_box);

  if (IsReadAsTwoLinesAlong(first_box, crop_boxes, is_along_x)) return true;
  if (!IsNearSquare(first_box)) return false;

  return IsReadAsTwoLinesAlong(
    first_box,
    crop_boxes.filter(crop_box => IsHorizontal(crop_box) !== is_along_x),
    !is_along_x
  );
}

function IsSameLine(first: BboxPx, second: BboxPx): boolean {
  return (
    ComputeBoxIntersectionAreaPx(first, second) >=
    TILE_MERGE_MIN_OVERLAP_RATIO *
      Math.min(ComputeBoxAreaPx(first), ComputeBoxAreaPx(second))
  );
}

function IsInside(inner: BboxPx, outer: BboxPx): boolean {
  return (
    ComputeBoxIntersectionAreaPx(inner, outer) >=
    TILE_MERGE_MIN_OVERLAP_RATIO * ComputeBoxAreaPx(inner)
  );
}

function IsCoveredAlong(inner: BboxPx, outer: BboxPx): boolean {
  const tolerance_px = Math.min(inner.width_px, inner.height_px);

  return IsHorizontal(inner)
    ? outer.x_px - tolerance_px <= inner.x_px &&
        inner.x_px + inner.width_px <=
          outer.x_px + outer.width_px + tolerance_px
    : outer.y_px - tolerance_px <= inner.y_px &&
        inner.y_px + inner.height_px <=
          outer.y_px + outer.height_px + tolerance_px;
}

function IsTakenOverBy(nested_box: BboxPx, crop_box: BboxPx): boolean {
  return IsInside(nested_box, crop_box) && IsCoveredAlong(nested_box, crop_box);
}

function IsClearOfOtherLines(
  crop_line: DetectedLine,
  unreplaced_lines: readonly DetectedLine[],
  nested_lines: readonly DetectedLine[]
): boolean {
  return !unreplaced_lines.some(
    unreplaced_line =>
      IsSameLine(crop_line.bbox_px, unreplaced_line.bbox_px) &&
      !(
        nested_lines.includes(unreplaced_line) &&
        IsTakenOverBy(unreplaced_line.bbox_px, crop_line.bbox_px)
      )
  );
}

export function CombineCropLines(
  first_lines: readonly DetectedLine[],
  crop_lines: readonly DetectedLine[]
): CombinedLines {
  const crop_boxes = crop_lines.map(crop_line => crop_line.bbox_px);
  const replaced_lines = first_lines.filter(first_line =>
    IsReadAsTwoLines(first_line.bbox_px, crop_boxes)
  );
  const unreplaced_lines = first_lines.filter(
    first_line => !replaced_lines.includes(first_line)
  );
  const nested_lines = unreplaced_lines.filter(unreplaced_line =>
    replaced_lines.some(replaced_line =>
      IsInside(unreplaced_line.bbox_px, replaced_line.bbox_px)
    )
  );
  const certain_crop_lines = crop_lines.filter(crop_line =>
    IsClearOfOtherLines(crop_line, unreplaced_lines, nested_lines)
  );
  const kept_lines = unreplaced_lines.filter(
    unreplaced_line =>
      !nested_lines.includes(unreplaced_line) ||
      !certain_crop_lines.some(crop_line =>
        IsTakenOverBy(unreplaced_line.bbox_px, crop_line.bbox_px)
      )
  );
  const added_lines = crop_lines.filter(
    crop_line =>
      !kept_lines.some(kept_line =>
        IsSameLine(crop_line.bbox_px, kept_line.bbox_px)
      )
  );

  return {
    lines: [...kept_lines, ...added_lines],
    first_pass_line_count: kept_lines.length
  };
}
