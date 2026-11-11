import type {
  BboxPx,
  RegionAppearance,
  RegionBackdrop,
  RegionFrame,
  TextRegion
} from '@/services/database';
import type { RgbColor } from '@/types/rgb-color';
import {
  BOXED_TEXT_MIN_CLEAN_RATIO,
  COVER_PAD_MIN_PX,
  COVER_PAD_RATIO,
  RING_INNER_PAD_MIN_PX,
  RING_INNER_PAD_RATIO,
  RING_WIDTH_MIN_PX,
  RING_WIDTH_RATIO
} from '../constants/region-appearance';
import type {
  GlyphEstimate,
  ImageSize,
  PixelBox,
  RgbaImage
} from '../types/region-appearance';
import { ClassifyLettering } from './classify-lettering';
import {
  ClassifyBackdrop,
  EstimateBackgroundColor,
  IsNearFlatBackdrop,
  ListInteriorPixels,
  ListRingPixels,
  MeasureBackdrop,
  type BackdropMeasure
} from './estimate-background';
import { EstimateInkColor } from './estimate-ink-color';
import { FindTextBoxCandidates } from './find-text-box-candidates';
import {
  ComputeSearchWindow,
  FloodTextPaper,
  IsClosedFill,
  MeasureFillCleanRatio,
  type PaperFill
} from './flood-paper';
import { ComputePaddedBox, GrowCoverBox } from './grow-cover-box';
import { MeasureEnclosure } from './measure-enclosure';
import { ExpandPixelBox, ToPageBox } from './pixel-box';

function ComputeInnerPad(glyph_size_px: number): number {
  return Math.max(
    RING_INNER_PAD_MIN_PX,
    Math.round(RING_INNER_PAD_RATIO * glyph_size_px)
  );
}

function IsBoxedTextFill(fill: PaperFill, text_box: PixelBox): boolean {
  return (
    IsClosedFill(fill) &&
    MeasureFillCleanRatio(fill, text_box) >= BOXED_TEXT_MIN_CLEAN_RATIO
  );
}

function ClassifyBackdropAndFloodPaper(input: {
  image: RgbaImage;
  window: PixelBox | null;
  box: PixelBox;
  text_box: PixelBox;
  background_color: RgbColor;
  backdrop_measure: BackdropMeasure;
}): { backdrop: RegionBackdrop; fill: PaperFill | null } {
  const { image, window, box, background_color, backdrop_measure } = input;
  const measured_backdrop = ClassifyBackdrop(backdrop_measure);
  const is_floodable =
    window !== null &&
    (measured_backdrop === 'flat' || IsNearFlatBackdrop(backdrop_measure));

  if (!is_floodable) return { backdrop: measured_backdrop, fill: null };

  const fill = FloodTextPaper({ image, window, box, background_color });

  if (measured_backdrop === 'flat') return { backdrop: 'flat', fill };

  return IsBoxedTextFill(fill, input.text_box)
    ? { backdrop: 'flat', fill }
    : { backdrop: 'textured', fill: null };
}

// One region's appearance from the decoded page. Boxes
// come in decoded pixels and go out in page pixels.
export function AnalyzeRegion(input: {
  image: RgbaImage;
  scale: number;
  page_size: ImageSize;
  reference_height_px: number;
  region: TextRegion;
  box: PixelBox;
  glyph: GlyphEstimate;
  ring_glyph_size_px: number;
  other_boxes: readonly PixelBox[];
  other_glyph_sizes_px: readonly number[];
}): RegionAppearance {
  const {
    image,
    scale,
    page_size,
    reference_height_px,
    region,
    box,
    glyph,
    ring_glyph_size_px,
    other_boxes
  } = input;
  const glyph_size_px = glyph.glyph_size_px;
  const inner_pad_px = ComputeInnerPad(glyph_size_px);
  const ring_inner_pad_px = ComputeInnerPad(ring_glyph_size_px);
  const ring_width_px = Math.max(
    RING_WIDTH_MIN_PX,
    Math.round(RING_WIDTH_RATIO * ring_glyph_size_px)
  );
  const interior_pixels = ListInteriorPixels(image, box);
  const ring_pixels = ListRingPixels(
    image,
    box,
    ring_inner_pad_px,
    ring_width_px
  );
  const background_color = EstimateBackgroundColor(image, [
    ...interior_pixels,
    ...ring_pixels
  ]);
  const backdrop_measure = MeasureBackdrop({
    image,
    background_color,
    interior_pixels,
    ring_pixels
  });
  const ink_color = EstimateInkColor(image, box, background_color);
  const window = ComputeSearchWindow(box, image, reference_height_px);
  const { backdrop, fill } = ClassifyBackdropAndFloodPaper({
    image,
    window,
    box,
    text_box: ExpandPixelBox(box, inner_pad_px, image),
    background_color,
    backdrop_measure
  });
  const frame: RegionFrame = fill && IsClosedFill(fill) ? 'closed' : 'open';
  const pad_px = Math.max(
    COVER_PAD_MIN_PX,
    Math.round(COVER_PAD_RATIO * glyph_size_px)
  );
  const padded_box = ComputePaddedBox(box, pad_px, other_boxes, image);
  const cover_box =
    backdrop === 'flat'
      ? GrowCoverBox({
          image,
          box,
          padded_box,
          background_color,
          blocked_boxes: other_boxes.map(other_box =>
            ExpandPixelBox(other_box, inner_pad_px, image)
          )
        })
      : padded_box;
  const lettering = ClassifyLettering({
    glyph_size_px,
    other_glyph_sizes_px: input.other_glyph_sizes_px,
    frame,
    source_text: region.source_text,
    box,
    image_width_px: image.width_px,
    reference_height_px
  });
  const candidate_boxes_px = FindTextBoxCandidates({
    image,
    box,
    padded_box,
    window,
    fill,
    frame,
    backdrop,
    background_color,
    glyph,
    inner_pad_px,
    other_boxes
  })
    .map(candidate => ToPageBox(candidate, scale, page_size))
    .filter((candidate): candidate is BboxPx => candidate !== null);

  return {
    background_color,
    ink_color,
    frame,
    enclosure_ratio: MeasureEnclosure({
      image,
      box,
      background_color,
      excluded_boxes: other_boxes
    }),
    backdrop,
    lettering,
    glyph_size_px: Math.max(1, Math.round(glyph_size_px / scale)),
    is_vertical: glyph.is_vertical,
    cover_box_px: ToPageBox(cover_box, scale, page_size) ?? {
      ...region.bbox_px
    },
    text_box_candidates_px:
      candidate_boxes_px.length > 0
        ? candidate_boxes_px
        : [{ ...region.bbox_px }]
  };
}
