import type { OcrLine, OcrRecognizer } from '@/features/ocr-engine';
import type { GlyphHint } from '@/features/region-appearance';
import type { ReadingDirection } from '@/features/settings';
import { IsWordLine } from '@/lib/text-lines';
import type { SourceLanguage, TextRegion } from '@/services/database';
import { UnionBoxes } from './box-geometry';
import { CreateGlyphHint } from './create-glyph-hint';
import { DetectSourceLanguage } from './detect-source-language';
import { FilterOcrLines } from './filter-ocr-lines';
import { GroupOcrLines } from './group-ocr-lines';
import { MergeNestedGroups } from './merge-nested-groups';
import { OrderRegionLines } from './order-region-lines';
import { OrderRegions, ResolveReadingDirection } from './order-regions';
import { IsOwnedByPage } from './seam-owner';

export type OcrRegionAssembly = {
  regions: TextRegion[];
  source_language: SourceLanguage;
  kept_line_count: number;
  glyph_hints: GlyphHint[]; // one for each region, in the same order
};

type UnnumberedRegion = Omit<TextRegion, 'region_id'> & {
  lines: readonly OcrLine[];
};

const REGION_ID_PREFIX = 'r';
const REGION_LINE_SEPARATOR = '\n';

function CreateRegion(ordered_lines: readonly OcrLine[]): UnnumberedRegion {
  return {
    bbox_px: UnionBoxes(ordered_lines.map(line => line.bbox_px)),
    kind: 'speech',
    source_text: ordered_lines
      .map(line => line.text)
      .join(REGION_LINE_SEPARATOR),
    lines: ordered_lines
  };
}

function HasWordLine(lines: readonly OcrLine[]): boolean {
  return lines.some(line => IsWordLine(line.text));
}

export function AssembleOcrRegions(input: {
  lines: OcrLine[];
  reading_direction: ReadingDirection;
  recognizer: OcrRecognizer;
  owner_page_height_px?: number;
}): OcrRegionAssembly {
  const kept_lines = FilterOcrLines(input.lines);
  // The language and the reading direction come from word lines.
  const word_lines = kept_lines.filter(line => IsWordLine(line.text));
  const source_language = DetectSourceLanguage(word_lines, input.recognizer);
  const direction = ResolveReadingDirection(
    input.reading_direction,
    source_language,
    word_lines
  );
  const ordered_regions = OrderRegions(
    MergeNestedGroups(
      GroupOcrLines(kept_lines).filter(HasWordLine).map(OrderRegionLines)
    ).map(CreateRegion),
    direction
  );
  const owner_page_height_px = input.owner_page_height_px;
  const owned_regions =
    owner_page_height_px === undefined
      ? ordered_regions
      : ordered_regions.filter(region =>
          IsOwnedByPage(region.lines, owner_page_height_px)
        );
  const numbered_regions = owned_regions.map((region, region_index) => ({
    ...region,
    region_id: `${REGION_ID_PREFIX}${region_index + 1}`
  }));

  return {
    regions: numbered_regions.map(region => ({
      region_id: region.region_id,
      bbox_px: region.bbox_px,
      kind: region.kind,
      source_text: region.source_text
    })),
    source_language,
    kept_line_count: kept_lines.length,
    glyph_hints: numbered_regions.map(region =>
      CreateGlyphHint(region.region_id, region.lines)
    )
  };
}
