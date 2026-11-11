import type { OcrLine } from '@/features/ocr-engine';
import type { SeamSide } from '@/lib/stacked-images';
import type { BboxPx } from '@/services/database';
import {
  SEAM_COVERED_LINE_MIN_AREA_RATIO,
  SEAM_EDGE_TOLERANCE_PX,
  SEAM_TRIGGER_THICKNESS_RATIO
} from '../constants/ocr-reader';
import { ComputeIntersectionAreaPx, ReadBoxBottom } from './box-geometry';
import type { PixelSizePx, SeamStrip } from './seam-strip-geometry';

function ReadLineThickness(line: OcrLine): number {
  return line.is_vertical ? line.bbox_px.width_px : line.bbox_px.height_px;
}

export function IsSeamTriggered(
  lines: readonly OcrLine[],
  side: SeamSide,
  page_height_px: number
): boolean {
  return lines.some(line => {
    const reach_px = SEAM_TRIGGER_THICKNESS_RATIO * ReadLineThickness(line);

    return side === 'below'
      ? page_height_px - ReadBoxBottom(line.bbox_px) <= reach_px
      : line.bbox_px.y_px <= reach_px;
  });
}

function IsTouchingStripEdge(box: BboxPx, strip: SeamStrip): boolean {
  return (
    box.y_px <= SEAM_EDGE_TOLERANCE_PX ||
    ReadBoxBottom(box) >= strip.height_px - SEAM_EDGE_TOLERANCE_PX
  );
}

function IsOnNeighborSideOfSeam(
  box: BboxPx,
  strip: SeamStrip,
  side: SeamSide
): boolean {
  return side === 'below'
    ? ReadBoxBottom(box) > strip.upper_band_px - SEAM_EDGE_TOLERANCE_PX
    : box.y_px < strip.upper_band_px + SEAM_EDGE_TOLERANCE_PX;
}

function MapStripBoxToPage(
  box: BboxPx,
  strip: SeamStrip,
  side: SeamSide,
  page_size: PixelSizePx
): BboxPx {
  if (side === 'below') {
    return {
      ...box,
      y_px: page_size.height_px - strip.upper_band_px + box.y_px
    };
  }

  const ToPagePx = (strip_px: number) =>
    (strip_px * page_size.width_px) / strip.width_px;

  return {
    x_px: ToPagePx(box.x_px),
    y_px: ToPagePx(box.y_px - strip.upper_band_px),
    width_px: ToPagePx(box.width_px),
    height_px: ToPagePx(box.height_px)
  };
}

function IsCoveredByStripLine(
  box: BboxPx,
  strip_lines: readonly OcrLine[]
): boolean {
  const area_px = box.width_px * box.height_px;

  return strip_lines.some(
    strip_line =>
      ComputeIntersectionAreaPx(box, strip_line.bbox_px) >=
      SEAM_COVERED_LINE_MIN_AREA_RATIO * area_px
  );
}

export function SelectSeamLines(input: {
  own_lines: readonly OcrLine[];
  strip_lines: readonly OcrLine[];
  strip: SeamStrip;
  side: SeamSide;
  page_size: PixelSizePx;
}): {
  own_lines: OcrLine[];
  strip_lines: OcrLine[];
  dropped_own_line_count: number;
} {
  const strip_lines = input.strip_lines
    .filter(
      line =>
        !IsTouchingStripEdge(line.bbox_px, input.strip) &&
        IsOnNeighborSideOfSeam(line.bbox_px, input.strip, input.side)
    )
    .map(line => ({
      ...line,
      bbox_px: MapStripBoxToPage(
        line.bbox_px,
        input.strip,
        input.side,
        input.page_size
      )
    }));
  const own_lines = input.own_lines.filter(
    line => !IsCoveredByStripLine(line.bbox_px, strip_lines)
  );

  return {
    own_lines,
    strip_lines,
    dropped_own_line_count: input.own_lines.length - own_lines.length
  };
}
