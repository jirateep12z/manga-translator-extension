import type { OcrLine } from '@/features/ocr-engine';

function IsAboveOrLeftOf(line: OcrLine, other: OcrLine): boolean {
  return (
    line.bbox_px.y_px < other.bbox_px.y_px ||
    (line.bbox_px.y_px === other.bbox_px.y_px &&
      line.bbox_px.x_px < other.bbox_px.x_px)
  );
}

export function IsOwnedByPage(
  lines: readonly OcrLine[],
  page_height_px: number
): boolean {
  const topmost_line = lines.reduce<OcrLine | null>(
    (topmost, line) =>
      topmost === null || IsAboveOrLeftOf(line, topmost) ? line : topmost,
    null
  );

  if (topmost_line === null) return false;

  const center_y_px =
    topmost_line.bbox_px.y_px + topmost_line.bbox_px.height_px / 2;

  return center_y_px >= 0 && center_y_px < page_height_px;
}
