import type { DocumentRect } from '../types/overlay';

// The area that two rects share, in square CSS pixels. Rects that only touch
// share none.
function CalculateOverlapAreaSqPx(
  first: DocumentRect,
  second: DocumentRect
): number {
  const overlap_width_px =
    Math.min(first.left_px + first.width_px, second.left_px + second.width_px) -
    Math.max(first.left_px, second.left_px);
  const overlap_height_px =
    Math.min(first.top_px + first.height_px, second.top_px + second.height_px) -
    Math.max(first.top_px, second.top_px);

  return Math.max(0, overlap_width_px) * Math.max(0, overlap_height_px);
}

export function IsClearOf(
  rect: DocumentRect,
  obstacles: readonly DocumentRect[]
): boolean {
  return obstacles.every(
    obstacle => CalculateOverlapAreaSqPx(rect, obstacle) === 0
  );
}
