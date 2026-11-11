import type { RenderedRegion } from '@/features/chapter-translation';
import type { ContentRect } from '@/lib/content-rect';
import type { RgbColor } from '@/types/rgb-color';

export type DocumentRect = ContentRect;

export type PageBadge = {
  kind: 'translating' | 'failed' | 'no-text' | 'already-in-target' | 'warnings';
  label: string;
};

export type FittedText = {
  font_size_px: number;
  box_height_px: number;
  is_overflowing: boolean;
};
export type BlendedFit = FittedText & { is_word_split: boolean };

export type PixelSize = { width_px: number; height_px: number };
export type MeasureTextHeight = (
  width_px: number,
  font_size_px: number
) => number;
export type OverlayFont = 'itim' | 'fallback';
export type OverlayFontStatus = 'loading' | OverlayFont;
export type OverlayFontLoad = {
  font: OverlayFont;
  load_ms: number;
  outcome: 'loaded' | 'failed' | 'timed_out';
};
export type OverlayTypography = { font_family: string; font_weight: number };
// Rects in plans are relative to the page's content rect, in CSS pixels.
export type ClipInsets = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};
export type PatchPlan =
  | {
      kind: 'solid' | 'tint';
      rect: DocumentRect;
      color: RgbColor;
      alpha: number;
      radius_px: number;
      feather_px: number;
      clip_insets_px: ClipInsets;
    }
  | {
      kind: 'blur';
      rect: DocumentRect;
      color: RgbColor;
      alpha: number;
      blur_px: number;
      fade_px: number;
      clip_insets_px: ClipInsets;
    };
export type HaloPlan = { color: RgbColor; width_px: number };
export type BlendedTextPlan = {
  font: OverlayFont;
  rect: DocumentRect;
  font_size_px: number;
  is_overflowing: boolean;
  color: RgbColor;
  halo: HaloPlan | null;
  has_outline: boolean;
  is_keeping_line_breaks: boolean;
};
export type LabelShape = {
  width_px: number;
  height_px: number;
  font_size_px: number;
};
export type LabelSlot = { rect: DocumentRect; shape_index: number };
export type RedrawnRegionPlan = {
  kind: 'redrawn';
  patch: PatchPlan | null;
  text: BlendedTextPlan;
};
export type ReplacementPlanner = (
  obstacle_rects: readonly DocumentRect[]
) => RedrawnRegionPlan;
export type LabelRegionPlan = {
  kind: 'label';
  patch: null;
  text: BlendedTextPlan;
  shape_texts: BlendedTextPlan[];
  PlanReplacement: ReplacementPlanner;
};
export type BlendedRegionPlan = RedrawnRegionPlan | LabelRegionPlan;
export type BlendedStyle = {
  font: OverlayFont;
  is_blur_supported: boolean;
  MeasureText: (text: string, width_px: number, font_size_px: number) => number;
  MeasureTextKeepingLineBreaks: (
    text: string,
    width_px: number,
    font_size_px: number
  ) => number;
  MeasureWidestWord: (text: string, font_size_px: number) => number;
};
export type PageBounds = {
  width_px: number;
  top_px: number;
  bottom_px: number;
};
export type StackedExtent = { top_px: number; bottom_px: number };
export type DrawnRegion = {
  region: RenderedRegion;
  region_rect: DocumentRect;
  plan: BlendedRegionPlan | null; // null: today's style
  bounds: PageBounds;
};
export type PlacedPageLabels = {
  drawn_regions: DrawnRegion[];
  moved_label_count: number;
  replaced_label_count: number;
};
export type OverlayPageCounts = {
  region_count: number;
  blended_count: number;
  current_style_count: number;
  unchanged_count: number;
  label_count: number;
  blur_count: number;
  tint_count: number;
  overflow_count: number;
  moved_label_count: number;
  replaced_label_count: number;
};
export type OverlayPagePlan = {
  drawn_regions: DrawnRegion[];
  counts: OverlayPageCounts;
  plan_ms: number;
};
