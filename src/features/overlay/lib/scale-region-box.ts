import type { BboxPx } from '@/services/database';
import type { DocumentRect } from '../types/overlay';

export function ScaleRegionBox(
  bbox_px: BboxPx,
  natural_size: { width_px: number; height_px: number },
  content_rect: DocumentRect
): DocumentRect {
  if (natural_size.width_px <= 0 || natural_size.height_px <= 0) {
    return {
      left_px: content_rect.left_px,
      top_px: content_rect.top_px,
      width_px: 0,
      height_px: 0
    };
  }

  const scale_x = content_rect.width_px / natural_size.width_px;
  const scale_y = content_rect.height_px / natural_size.height_px;

  return {
    left_px: content_rect.left_px + bbox_px.x_px * scale_x,
    top_px: content_rect.top_px + bbox_px.y_px * scale_y,
    width_px: bbox_px.width_px * scale_x,
    height_px: bbox_px.height_px * scale_y
  };
}
