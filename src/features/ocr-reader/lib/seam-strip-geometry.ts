export type PixelSizePx = { width_px: number; height_px: number };

export type SeamStrip = {
  width_px: number;
  height_px: number;
  upper_band_px: number;
  lower_band_source_px: number;
  lower_band_px: number;
  lower_scale: number;
};

const INVALID_SIZE_MESSAGE = 'A seam strip needs images with a positive size.';

function AssertPositiveSize(size: PixelSizePx): void {
  if (!(size.width_px > 0 && size.height_px > 0)) {
    throw new Error(INVALID_SIZE_MESSAGE);
  }
}

export function ComputeBandHeightPx(size: PixelSizePx): number {
  AssertPositiveSize(size);

  return Math.min(Math.round(size.height_px / 2), size.width_px);
}

export function ComputeSeamStrip(
  upper: PixelSizePx,
  lower: PixelSizePx
): SeamStrip {
  const upper_band_px = ComputeBandHeightPx(upper);
  const lower_band_source_px = ComputeBandHeightPx(lower);
  const lower_scale = upper.width_px / lower.width_px;
  const lower_band_px = Math.round(
    (lower_band_source_px * upper.width_px) / lower.width_px
  );

  return {
    width_px: upper.width_px,
    height_px: upper_band_px + lower_band_px,
    upper_band_px,
    lower_band_source_px,
    lower_band_px,
    lower_scale
  };
}
