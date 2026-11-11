import type { GlyphHint } from '@/features/region-appearance';
import type { PageReadingRecord } from '@/services/database';

function IsStoredGlyphSize(glyph_size_px: unknown): glyph_size_px is number {
  return (
    typeof glyph_size_px === 'number' &&
    Number.isFinite(glyph_size_px) &&
    glyph_size_px > 0
  );
}

export function ListStoredGlyphHints(reading: PageReadingRecord): GlyphHint[] {
  return reading.regions.flatMap(region => {
    const appearance = region.appearance;

    if (
      !appearance ||
      !IsStoredGlyphSize(appearance.glyph_size_px) ||
      typeof appearance.is_vertical !== 'boolean'
    ) {
      return [];
    }

    return [
      {
        region_id: region.region_id,
        glyph_size_px: appearance.glyph_size_px,
        is_vertical: appearance.is_vertical
      }
    ];
  });
}
