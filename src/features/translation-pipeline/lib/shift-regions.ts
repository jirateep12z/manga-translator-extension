import type { BboxPx, TextRegion } from '@/services/database';

function ShiftBox(box: BboxPx, delta_y_px: number): BboxPx {
  return { ...box, y_px: box.y_px + delta_y_px };
}

export function ShiftRegionsVertically(
  regions: readonly TextRegion[],
  delta_y_px: number
): TextRegion[] {
  return regions.map(region => ({
    ...region,
    bbox_px: ShiftBox(region.bbox_px, delta_y_px),
    ...(region.appearance
      ? {
          appearance: {
            ...region.appearance,
            cover_box_px: ShiftBox(region.appearance.cover_box_px, delta_y_px),
            text_box_candidates_px:
              region.appearance.text_box_candidates_px.map(box =>
                ShiftBox(box, delta_y_px)
              )
          }
        }
      : {})
  }));
}
