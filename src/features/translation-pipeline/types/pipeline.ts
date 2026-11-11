import type { ReportedEntity, SpeechObservation } from '@/features/memory';
import type { PixelSizePx } from '@/features/ocr-reader';
import type { TargetLanguage } from '@/features/settings';
import type {
  BboxPx,
  PageReadingRecord,
  RegionAppearance,
  RegionKind,
  RegionTranslation,
  SourceLanguage
} from '@/services/database';
import type { REGION_ROLES } from '../constants/pipeline';

export type ImageTile = {
  tile_index: number;
  source_x_px: number;
  source_y_px: number;
  source_width_px: number;
  source_height_px: number;
  output_width_px: number;
  output_height_px: number;
};
export type NormalizedBox = [number, number, number, number];
export type NormalizedRegion = {
  bbox: NormalizedBox;
  source_text: string;
  kind: RegionKind;
};
export type ImageReadingResponse = {
  source_language: SourceLanguage;
  regions: NormalizedRegion[];
};
export type NameUse = {
  source_name: string;
  source_form: string;
  rendered: string;
};
export type TranslatedRegion = RegionTranslation & { names_used: NameUse[] };
export type RegionRole = (typeof REGION_ROLES)[number];
export type TranslationResponse = {
  translations: TranslatedRegion[];
  new_entities: ReportedEntity[];
  speech_observations: SpeechObservation[];
  page_note_en: string;
};
export type FinalizationResponse = {
  chapter_summary_en: string;
  synopsis_en: string;
};
export type ValidationResult<T> =
  { is_valid: true; value: T } | { is_valid: false; error: string };
export type NameViolation = {
  region_id: string;
  matched_name: string;
  expected_translation: string;
};
export type SpeechViolation = {
  region_id: string;
  kind:
    'alternative_form' | 'self_pronoun' | 'sentence_ending' | 'address_term';
  // '' when the rule has no speaker.
  speaker: string;
  // The required form, or for alternative_form the matched text.
  expected: string;
  // '' unless kind is address_term.
  listener: string;
};
export type ForeignScriptViolation = {
  region_id: string;
  foreign_text_runs: string[];
};
export type RepeatedLineViolation = {
  region_id: string;
  source_text: string;
  repeated_text: string;
};
export type CssRect = { x: number; y: number; width: number; height: number }; // viewport CSS pixels
export type CropRectPx = {
  x_px: number;
  y_px: number;
  width_px: number;
  height_px: number;
};
export type ImageSource =
  // `is_referrer_hidden`: the page loads the image without a Referer.
  | { type: 'url'; image_url: string; is_referrer_hidden: boolean }
  | { type: 'inline'; image_base64: string; mime_type: string }
  | {
      type: 'capture';
      image_url: string;
      rect_css_px: CssRect;
      device_pixel_ratio: number;
    };
export type InlineImage = { image_base64: string; mime_type: string };
export type ReadPageImageMessage = {
  action: 'read-page-image';
  image_url: string;
};
export type SeamNeighbor = { image_url: string; is_referrer_hidden: boolean };
export type SeamNeighbors = {
  above: SeamNeighbor | null;
  below: SeamNeighbor | null;
};
export type NeighborImage = { blob: Blob; size: PixelSizePx };
export type NeighborImages = {
  above: NeighborImage | null;
  below: NeighborImage | null;
};
export type PageJob = {
  tab_id: number;
  series_id: string;
  chapter_number: string;
  page_index: number;
  page_url: string;
  page_hostname: string;
  image_source: ImageSource;
  target_language: TargetLanguage;
  is_retranslation: boolean;
  // Serve only cached results, with no AI call, OCR run, or capture.
  is_cache_only: boolean;
  seam_neighbors: SeamNeighbors;
  run_started_at_ms: number;
};
export type RenderedRegion = {
  region_id: string;
  bbox_px: BboxPx;
  kind: RegionKind;
  source_text: string;
  translated_text: string | null;
  is_dialogue: boolean | null;
  appearance: RegionAppearance | null;
};
export type PageOutcome =
  | 'translated'
  | 'translated_with_warnings'
  | 'no_text'
  | 'already_in_target_language';
export type PageTranslationResult = {
  page_index: number;
  outcome: PageOutcome;
  image_width_px: number;
  image_height_px: number;
  source_language: SourceLanguage;
  target_language: TargetLanguage;
  regions: RenderedRegion[];
};
export type PageEnvironment = {
  window_id: number;
  signal: AbortSignal;
  prepared_reading: Promise<PageReadingRecord | null> | null;
  OnCaptureDone: () => void;
};
