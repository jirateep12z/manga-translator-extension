import { CalculateContrastRatio, CalculateLuma } from '@/lib/color';
import type { BboxPx, RegionAppearance, RegionKind } from '@/services/database';
import type { RgbColor } from '@/types/rgb-color';
import {
  BLACK_HALO_COLOR,
  BLUR_FADE_MIN_PX,
  BLUR_FADE_RATIO,
  BLUR_RADIUS_MIN_PX,
  BLUR_RADIUS_RATIO,
  BLUR_TINT_ALPHA,
  BUBBLE_MIN_ENCLOSURE_RATIO,
  DARK_TEXT_COLOR,
  HALO_BACKGROUND_MAX_LUMA,
  HALO_BACKGROUND_MIN_LUMA,
  HALO_MIN_PX,
  HALO_RATIO_TEXT,
  ITIM_STROKE_MIN_FONT_PX,
  LIGHT_TEXT_COLOR,
  MIN_LIGHT_COLOR_LUMA,
  MIN_TEXT_CONTRAST_RATIO,
  NEIGHBOR_TEXT_GAP_GLYPH_RATIO,
  PATCH_FEATHER_MIN_PX,
  PATCH_FEATHER_RATIO,
  TEXT_FONT_CAP_MAX_PX,
  TEXT_FONT_CAP_MIN_PX,
  TEXT_FONT_CAP_RATIO_HORIZONTAL,
  TEXT_FONT_CAP_RATIO_VERTICAL,
  TINT_FALLBACK_ALPHA,
  WHITE_HALO_COLOR
} from '../constants/overlay';
import type {
  BlendedFit,
  BlendedRegionPlan,
  BlendedTextPlan,
  ClipInsets,
  DocumentRect,
  HaloPlan,
  LabelRegionPlan,
  MeasureTextHeight,
  OverlayFont,
  PageBounds,
  PatchPlan,
  PixelSize,
  RedrawnRegionPlan,
  ReplacementPlanner
} from '../types/overlay';
import { ClipToOwnSide } from './clip-to-own-side';
import { FitBlendedText } from './fit-blended-text';
import { CenterGrownBox } from './fit-overlay-text';
import { ListRedrawnRects } from './list-redrawn-rects';
import {
  ComputeLabelFontSize,
  ComputeLabelHaloWidthPx,
  ListLabelShapes,
  PlaceLabel
} from './place-label';
import { IsClearOf } from './rect-overlap';
import { ScaleRegionBox } from './scale-region-box';

const SOLID_PATCH_ALPHA = 1;

// Scales a page box to CSS pixels, relative to the page's content rect.
type ScalePageBox = (box_px: BboxPx) => DocumentRect;

type MeasureWidestWordWidth = (font_size_px: number) => number;

type CandidateFit = {
  box_px: BboxPx;
  rect: DocumentRect;
  fitted: BlendedFit;
};

type TextColorChoice = { color: RgbColor; is_replaced: boolean };

function ClampFontSize(
  font_size_px: number,
  min_font_size_px: number,
  max_font_size_px: number
): number {
  return Math.min(max_font_size_px, Math.max(min_font_size_px, font_size_px));
}

function CalculateMaxFontSizePx(
  appearance: RegionAppearance,
  glyph_css_px: number
): number {
  const cap_ratio = appearance.is_vertical
    ? TEXT_FONT_CAP_RATIO_VERTICAL
    : TEXT_FONT_CAP_RATIO_HORIZONTAL;

  return Math.floor(
    ClampFontSize(
      glyph_css_px * cap_ratio,
      TEXT_FONT_CAP_MIN_PX,
      TEXT_FONT_CAP_MAX_PX
    )
  );
}

function CalculateArea(rect: DocumentRect): number {
  return rect.width_px * rect.height_px;
}

function IsBetterFit(candidate: CandidateFit, kept: CandidateFit): boolean {
  if (candidate.fitted.is_overflowing !== kept.fitted.is_overflowing) {
    return !candidate.fitted.is_overflowing;
  }

  if (candidate.fitted.is_word_split !== kept.fitted.is_word_split) {
    return !candidate.fitted.is_word_split;
  }

  if (candidate.fitted.font_size_px !== kept.fitted.font_size_px) {
    return candidate.fitted.font_size_px > kept.fitted.font_size_px;
  }

  return CalculateArea(candidate.rect) > CalculateArea(kept.rect);
}

function FitCandidates(input: {
  candidate_boxes_px: readonly BboxPx[];
  max_font_size_px: number;
  ScaleBox: ScalePageBox;
  MeasureTextHeight: MeasureTextHeight;
  MeasureWidestWordWidth: MeasureWidestWordWidth;
}): CandidateFit[] {
  return input.candidate_boxes_px.map((box_px): CandidateFit => {
    const rect = input.ScaleBox(box_px);

    return {
      box_px,
      rect,
      fitted: FitBlendedText({
        box_width_px: rect.width_px,
        box_height_px: rect.height_px,
        max_font_size_px: input.max_font_size_px,
        MeasureTextHeight: font_size_px =>
          input.MeasureTextHeight(rect.width_px, font_size_px),
        MeasureWidestWordWidth: input.MeasureWidestWordWidth
      })
    };
  });
}

// IsRegionAppearance guarantees at least one candidate.
function ChooseTextBox(
  candidate_fits: readonly CandidateFit[],
  IsClearFit: (fit: CandidateFit) => boolean
): CandidateFit {
  const clear_fits = candidate_fits.filter(IsClearFit);

  return (clear_fits.length > 0 ? clear_fits : candidate_fits).reduce(
    (kept, candidate) => (IsBetterFit(candidate, kept) ? candidate : kept)
  );
}

// Remembers the widest word's width for each font size. The widest word does
// not depend on the box, so a region measures it once for each font size and
// reuses it across its candidates.
function CacheMeasureBySize(
  Measure: MeasureWidestWordWidth
): MeasureWidestWordWidth {
  const width_by_font_size_px = new Map<number, number>();

  return font_size_px => {
    const cached_width_px = width_by_font_size_px.get(font_size_px);

    if (cached_width_px !== undefined) return cached_width_px;

    const width_px = Measure(font_size_px);

    width_by_font_size_px.set(font_size_px, width_px);

    return width_px;
  };
}

function UnitePageBoxes(first_box_px: BboxPx, second_box_px: BboxPx): BboxPx {
  const x_px = Math.min(first_box_px.x_px, second_box_px.x_px);
  const y_px = Math.min(first_box_px.y_px, second_box_px.y_px);
  const right_px = Math.max(
    first_box_px.x_px + first_box_px.width_px,
    second_box_px.x_px + second_box_px.width_px
  );
  const bottom_px = Math.max(
    first_box_px.y_px + first_box_px.height_px,
    second_box_px.y_px + second_box_px.height_px
  );

  return {
    x_px,
    y_px,
    width_px: right_px - x_px,
    height_px: bottom_px - y_px
  };
}

function GrowRect(rect: DocumentRect, margin_px: number): DocumentRect {
  return {
    left_px: rect.left_px - margin_px,
    top_px: rect.top_px - margin_px,
    width_px: rect.width_px + margin_px * 2,
    height_px: rect.height_px + margin_px * 2
  };
}

type UnclippedPatchPlan = PatchPlan extends infer Patch
  ? Patch extends PatchPlan
    ? Omit<Patch, 'clip_insets_px'>
    : never
  : never;

function CalculateClipInsets(
  rect: DocumentRect,
  bounds: PageBounds
): ClipInsets | null {
  const right_edge_px = rect.left_px + rect.width_px;
  const bottom_edge_px = rect.top_px + rect.height_px;
  const is_inside_horizontally =
    Math.min(right_edge_px, bounds.width_px) > Math.max(rect.left_px, 0);
  const is_inside_vertically =
    Math.min(bottom_edge_px, bounds.bottom_px) >
    Math.max(rect.top_px, bounds.top_px);

  if (!is_inside_horizontally || !is_inside_vertically) return null;

  return {
    top: bounds.top_px - rect.top_px,
    right: right_edge_px - bounds.width_px,
    bottom: bottom_edge_px - bounds.bottom_px,
    left: 0 - rect.left_px
  };
}

function PlanPatch(input: {
  appearance: RegionAppearance;
  chosen_box_px: BboxPx;
  glyph_css_px: number;
  is_blur_supported: boolean;
  bounds: PageBounds;
  ScaleBox: ScalePageBox;
}): PatchPlan | null {
  const patch = PlanUnclippedPatch(input);
  const clip_insets_px = CalculateClipInsets(patch.rect, input.bounds);

  if (clip_insets_px === null) return null;

  return { ...patch, clip_insets_px };
}

// A solid patch on a flat backdrop; on a textured one, a blur, or a tint where
// the browser cannot blur.
function PlanUnclippedPatch(input: {
  appearance: RegionAppearance;
  chosen_box_px: BboxPx;
  glyph_css_px: number;
  is_blur_supported: boolean;
  ScaleBox: ScalePageBox;
}): UnclippedPatchPlan {
  const { appearance, glyph_css_px } = input;
  const feather_px = Math.max(
    PATCH_FEATHER_MIN_PX,
    glyph_css_px * PATCH_FEATHER_RATIO
  );

  if (appearance.backdrop === 'flat') {
    return {
      kind: 'solid',
      rect: input.ScaleBox(
        UnitePageBoxes(appearance.cover_box_px, input.chosen_box_px)
      ),
      color: appearance.background_color,
      alpha: SOLID_PATCH_ALPHA,
      radius_px: feather_px,
      feather_px
    };
  }

  const cover_rect = input.ScaleBox(appearance.cover_box_px);

  if (!input.is_blur_supported) {
    return {
      kind: 'tint',
      rect: cover_rect,
      color: appearance.background_color,
      alpha: TINT_FALLBACK_ALPHA,
      radius_px: feather_px,
      feather_px
    };
  }

  const fade_px = Math.max(BLUR_FADE_MIN_PX, glyph_css_px * BLUR_FADE_RATIO);

  return {
    kind: 'blur',
    rect: GrowRect(cover_rect, fade_px),
    color: appearance.background_color,
    alpha: BLUR_TINT_ALPHA,
    blur_px: Math.max(BLUR_RADIUS_MIN_PX, glyph_css_px * BLUR_RADIUS_RATIO),
    fade_px
  };
}

function IsDarkColor(color: RgbColor): boolean {
  return CalculateLuma(color) < MIN_LIGHT_COLOR_LUMA;
}

function ChooseTextColor(appearance: RegionAppearance): TextColorChoice {
  const { ink_color, background_color } = appearance;

  if (
    CalculateContrastRatio(ink_color, background_color) >=
    MIN_TEXT_CONTRAST_RATIO
  ) {
    return { color: ink_color, is_replaced: false };
  }

  const is_dark_text_chosen =
    CalculateContrastRatio(DARK_TEXT_COLOR, background_color) >=
    CalculateContrastRatio(LIGHT_TEXT_COLOR, background_color);

  return {
    color: is_dark_text_chosen ? DARK_TEXT_COLOR : LIGHT_TEXT_COLOR,
    is_replaced: true
  };
}

// The halo around redrawn text: only on a
// textured backdrop or after the text color was replaced, in the background
// color when that contrasts enough.
function PlanHalo(input: {
  appearance: RegionAppearance;
  text_color: TextColorChoice;
  font_size_px: number;
}): HaloPlan | null {
  const { appearance, text_color, font_size_px } = input;

  if (appearance.backdrop === 'flat' && !text_color.is_replaced) return null;

  const is_dark_text = IsDarkColor(text_color.color);
  const contrasting_halo_color = is_dark_text
    ? WHITE_HALO_COLOR
    : BLACK_HALO_COLOR;
  const background_luma = CalculateLuma(appearance.background_color);
  const is_background_halo = is_dark_text
    ? background_luma > HALO_BACKGROUND_MIN_LUMA
    : background_luma < HALO_BACKGROUND_MAX_LUMA;

  return {
    color: is_background_halo
      ? appearance.background_color
      : contrasting_halo_color,
    width_px: Math.max(HALO_MIN_PX, font_size_px * HALO_RATIO_TEXT)
  };
}

function HasOutline(font: OverlayFont, font_size_px: number): boolean {
  return font === 'itim' && font_size_px >= ITIM_STROKE_MIN_FONT_PX;
}

function PlanLabel(input: {
  appearance: RegionAppearance;
  region_rect: DocumentRect;
  bounds: PageBounds;
  glyph_css_px: number;
  font: OverlayFont;
  is_keeping_line_breaks: boolean;
  MeasureTextHeight: MeasureTextHeight;
  PlanReplacement: ReplacementPlanner;
}): LabelRegionPlan {
  const { region_rect, bounds } = input;
  const is_dark_ink = IsDarkColor(input.appearance.ink_color);
  const shape_texts = ListLabelShapes({
    region_rect,
    bounds,
    font_size_px: ComputeLabelFontSize(input.glyph_css_px),
    MeasureTextHeight: input.MeasureTextHeight
  }).map((shape): BlendedTextPlan => ({
    font: input.font,
    rect: PlaceLabel({ region_rect, bounds, shape }),
    font_size_px: shape.font_size_px,
    is_overflowing: false,
    color: is_dark_ink ? DARK_TEXT_COLOR : LIGHT_TEXT_COLOR,
    halo: {
      color: is_dark_ink ? WHITE_HALO_COLOR : BLACK_HALO_COLOR,
      width_px: ComputeLabelHaloWidthPx(shape.font_size_px)
    },
    has_outline: HasOutline(input.font, shape.font_size_px),
    is_keeping_line_breaks: input.is_keeping_line_breaks
  }));

  return {
    kind: 'label',
    patch: null,
    text: shape_texts[0],
    shape_texts,
    PlanReplacement: input.PlanReplacement
  };
}

function IsOpenBubble(input: {
  appearance: RegionAppearance;
  is_dialogue: boolean | null;
}): boolean {
  const { appearance } = input;

  return (
    input.is_dialogue === true &&
    appearance.backdrop === 'flat' &&
    !IsDarkColor(appearance.background_color) &&
    appearance.enclosure_ratio >= BUBBLE_MIN_ENCLOSURE_RATIO
  );
}

function IsLabeled(input: {
  appearance: RegionAppearance;
  kind: RegionKind;
  is_status_block: boolean;
  is_dialogue: boolean | null;
}): boolean {
  const { appearance } = input;

  return (
    input.is_status_block ||
    appearance.lettering !== 'text' ||
    input.kind === 'sfx' ||
    (appearance.frame === 'open' && !IsOpenBubble(input))
  );
}

type BlendedRegionInput = {
  appearance: RegionAppearance;
  bbox_px: BboxPx;
  neighbor_boxes_px: readonly BboxPx[];
  kind: RegionKind;
  is_status_block: boolean;
  is_dialogue: boolean | null;
  natural_size: PixelSize;
  content_size: PixelSize;
  bounds: PageBounds;
  font: OverlayFont;
  is_blur_supported: boolean;
  MeasureTextHeight: MeasureTextHeight;
  MeasureWidestWordWidth: MeasureWidestWordWidth;
};

type RedrawnRegionInput = BlendedRegionInput & {
  ScaleBox: ScalePageBox;
  glyph_css_px: number;
};

function BuildRedrawnPlan(
  input: RedrawnRegionInput,
  chosen: CandidateFit
): RedrawnRegionPlan {
  const { appearance, bounds, ScaleBox, glyph_css_px } = input;
  const { font_size_px } = chosen.fitted;
  const text_color = ChooseTextColor(appearance);

  return {
    kind: 'redrawn',
    patch: PlanPatch({
      appearance,
      chosen_box_px: chosen.box_px,
      glyph_css_px,
      is_blur_supported: input.is_blur_supported,
      bounds,
      ScaleBox
    }),
    text: {
      font: input.font,
      rect: CenterGrownBox(chosen.rect, chosen.fitted.box_height_px),
      font_size_px,
      is_overflowing: chosen.fitted.is_overflowing,
      color: text_color.color,
      halo: PlanHalo({ appearance, text_color, font_size_px }),
      has_outline: HasOutline(input.font, font_size_px),
      is_keeping_line_breaks: input.is_status_block
    }
  };
}

function FitRegionCandidates(input: RedrawnRegionInput): CandidateFit[] {
  const { appearance, ScaleBox, glyph_css_px } = input;
  const neighbor_gap_px =
    appearance.glyph_size_px * NEIGHBOR_TEXT_GAP_GLYPH_RATIO;

  return FitCandidates({
    candidate_boxes_px: appearance.text_box_candidates_px.map(box_px =>
      ClipToOwnSide({
        box_px,
        own_box_px: input.bbox_px,
        neighbor_boxes_px: input.neighbor_boxes_px,
        gap_px: neighbor_gap_px
      })
    ),
    max_font_size_px: CalculateMaxFontSizePx(appearance, glyph_css_px),
    ScaleBox,
    MeasureTextHeight: input.MeasureTextHeight,
    MeasureWidestWordWidth: CacheMeasureBySize(input.MeasureWidestWordWidth)
  });
}

function IsFitClearOf(
  input: RedrawnRegionInput,
  fit: CandidateFit,
  obstacle_rects: readonly DocumentRect[]
): boolean {
  const is_text_within_rect = !fit.fitted.is_overflowing;

  return (
    is_text_within_rect &&
    ListRedrawnRects(BuildRedrawnPlan(input, fit)).every(rect =>
      IsClearOf(rect, obstacle_rects)
    )
  );
}

function PlanRedrawn(
  input: RedrawnRegionInput,
  candidate_fits: readonly CandidateFit[],
  obstacle_rects: readonly DocumentRect[]
): RedrawnRegionPlan {
  const chosen = ChooseTextBox(candidate_fits, fit =>
    IsFitClearOf(input, fit, obstacle_rects)
  );

  return BuildRedrawnPlan(input, chosen);
}

export function PlanBlendedRegion(
  input: BlendedRegionInput
): BlendedRegionPlan {
  const { appearance, natural_size, content_size } = input;
  const content_rect: DocumentRect = { left_px: 0, top_px: 0, ...content_size };
  const ScaleBox: ScalePageBox = box_px =>
    ScaleRegionBox(box_px, natural_size, content_rect);
  const glyph_css_px =
    (appearance.glyph_size_px * content_size.width_px) / natural_size.width_px;
  const redrawn_input: RedrawnRegionInput = {
    ...input,
    ScaleBox,
    glyph_css_px
  };
  let candidate_fits: CandidateFit[] | undefined;
  const PlanRedrawnClearOf: ReplacementPlanner = obstacle_rects => {
    candidate_fits ??= FitRegionCandidates(redrawn_input);

    return PlanRedrawn(redrawn_input, candidate_fits, obstacle_rects);
  };

  if (!IsLabeled(input)) return PlanRedrawnClearOf([]);

  return PlanLabel({
    appearance,
    region_rect: ScaleBox(input.bbox_px),
    bounds: input.bounds,
    glyph_css_px,
    font: input.font,
    is_keeping_line_breaks: input.is_status_block,
    MeasureTextHeight: input.MeasureTextHeight,
    PlanReplacement: PlanRedrawnClearOf
  });
}
