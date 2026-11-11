import type { SeamSide } from '@/lib/stacked-images';
import type { NeighborImages, SpeechViolation } from '../types/pipeline';

export const SEAM_SIDES: readonly SeamSide[] = ['above', 'below'];
export const NO_NEIGHBOR_IMAGES: Readonly<NeighborImages> = Object.freeze({
  above: null,
  below: null
});
export const SEAM_STRIP_CACHE_MAX_ENTRIES = 15;
export const SEAM_STRIP_CACHE_TTL_MS = 6 * 60 * 1000;

export const TALL_IMAGE_RATIO = 2.0;
export const TILE_HEIGHT_RATIO = 1.5;
export const TILE_OVERLAP_RATIO = 0.1;
export const MAX_TILE_SIDE_PX = 1600;
export const JPEG_QUALITY = 0.9;
export const NORMALIZED_BOX_MAX = 1000;
// Box snapping decodes pages at most this wide and this large, so spreads and
// long strips stay cheap in the service worker.
export const SNAP_MAX_IMAGE_WIDTH_PX = 2000;
export const SNAP_MAX_IMAGE_PIXELS = 12_000_000;
export const DEDUP_IOU_THRESHOLD = 0.5;
export const IMAGE_READING_TEMPERATURE = 0;
export const TRANSLATION_TEMPERATURE = 0.3;
export const FINALIZATION_TEMPERATURE = 0.2;
export const REGION_ROLES = ['dialogue', 'sound_effect', 'other'] as const;
export const IS_RETRIED_BY_SPEECH_KIND: Readonly<
  Record<SpeechViolation['kind'], boolean>
> = {
  self_pronoun: true,
  sentence_ending: true,
  alternative_form: true,
  address_term: false
};
export const THAI_WE_PRONOUNS: readonly string[] = ['เรา'];
export const THAI_PLURAL_PRONOUN_PREFIX = 'พวก';
export const THAI_NON_PRONOUN_COMPOUNDS: readonly string[] = [
  'เจ้าหนู',
  'ไอ้หนู',
  'ยัยหนู',
  'อีหนู',
  'หนูน้อย',
  'ผมแดง',
  'ผมดำ',
  'ผมขาว',
  'ผมทอง',
  'ผมยาว',
  'ผมสั้น',
  'ผมหงอก',
  'ผมฟู',
  'ทรงผม',
  'ชั้นบน',
  'ชั้นล่าง',
  'ชั้นเรียน',
  'ชั้นยอด',
  'ห้องชั้น',
  'ครับผม'
];
export const OLLAMA_ORIGIN_RULE_ID = 1;
export const REFERER_RULE_ID_MIN = 1000;
export const REFERER_RULE_ID_MAX = 1999;
export const CAPTURE_MIN_INTERVAL_MS = 600;
export const IMAGE_FETCH_TIMEOUT_MS = 30_000;
export const PAGE_IMAGE_REPLY_TIMEOUT_MS = 35_000;
// Image formats first, as an <img> request asks. Some image hosts answer a
// bare `*/*` with text instead of image bytes.
export const IMAGE_ACCEPT_HEADER =
  'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8';
export const CAPTURE_QUEUE_KEY = 'capture';
export const WARM_UP_PAGE_INDEX = -1;
