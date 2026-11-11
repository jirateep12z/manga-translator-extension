import {
  LETTERING_THICKNESS_QUANTILE,
  SMALL_LETTERING_MAX_THICKNESS_PX,
  SMALL_LETTERING_MIN_LINE_COUNT
} from '../constants/ocr-engine';
import type { DetectedLine } from '../types/ocr-engine';

function ReadThicknessPx(line: DetectedLine): number {
  return Math.min(line.bbox_px.width_px, line.bbox_px.height_px);
}

export function IsSmallLettering(lines: readonly DetectedLine[]): boolean {
  if (lines.length < SMALL_LETTERING_MIN_LINE_COUNT) return false;

  const sorted_thicknesses_px = lines
    .map(ReadThicknessPx)
    .toSorted((left, right) => left - right);
  const quantile_index = Math.floor(
    LETTERING_THICKNESS_QUANTILE * (sorted_thicknesses_px.length - 1)
  );

  return (
    sorted_thicknesses_px[quantile_index] < SMALL_LETTERING_MAX_THICKNESS_PX
  );
}
