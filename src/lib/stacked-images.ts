import type { ContentRect } from './content-rect';

export const SEAM_ALIGN_TOLERANCE_CSS_PX = 1;
export const SEAM_MAX_GAP_CSS_PX = 2;
export const SEAM_MAX_OVERLAP_CSS_PX = 1;

export type SeamSide = 'above' | 'below';

export function IsStackedPair(upper: ContentRect, lower: ContentRect): boolean {
  const gap_px = lower.top_px - (upper.top_px + upper.height_px);

  return (
    Math.abs(upper.left_px - lower.left_px) <= SEAM_ALIGN_TOLERANCE_CSS_PX &&
    Math.abs(upper.width_px - lower.width_px) <= SEAM_ALIGN_TOLERANCE_CSS_PX &&
    gap_px >= -SEAM_MAX_OVERLAP_CSS_PX &&
    gap_px <= SEAM_MAX_GAP_CSS_PX
  );
}

export function FindStackedNeighbor<TKey>(
  page_rect: ContentRect,
  candidates: readonly { key: TKey; rect: ContentRect }[],
  side: SeamSide
): TKey | null {
  const stacked_candidates = candidates.filter(candidate =>
    side === 'below'
      ? IsStackedPair(page_rect, candidate.rect)
      : IsStackedPair(candidate.rect, page_rect)
  );

  return stacked_candidates.length === 1 ? stacked_candidates[0].key : null;
}
