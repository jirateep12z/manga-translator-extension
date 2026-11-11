export const MIN_MANGA_IMAGE_WIDTH_PX = 300;
export const MIN_MANGA_IMAGE_HEIGHT_PX = 200;
export const MIN_RELATIVE_RENDERED_WIDTH = 0.4;
export const MIN_RENDERED_PAGE_WIDTH_PX = 150;
export const MIN_MANGA_IMAGES_FOR_PANEL = 3;
export const RESCAN_DEBOUNCE_MS = 600;
// Pages that mutate nonstop (ads, timers) would otherwise never settle.
export const RESCAN_MAX_WAIT_MS = 900;
export const PLACEHOLDER_DATA_URL_MAX_LENGTH = 256;
// Page ids are remembered by image source for this many sources, so a long
// single-page-app session does not grow the map without bound.
export const MAX_TRACKED_PAGE_SOURCES = 900;
export const MIN_PAGE_LIST_IMAGES = 3;
export const MIN_SHARED_IMAGE_COUNT = 3;
export const MIN_SIMILAR_CLASS_RATIO = 0.5;
export const MIN_LARGER_PAGE_RATIO = 1.5;
export const MAX_COLUMN_CENTER_OFFSET_RATIO = 0.05;
export const PREVIOUS_CHAPTER_IMAGE_MS = 2000;
export const NO_REFERRER_POLICY = 'no-referrer';
export const LAZY_SOURCE_ATTRIBUTES = [
  'data-src',
  'data-original',
  'data-lazy-src'
] as const;
export const EXCLUDED_ANCESTOR_SELECTOR = 'header, nav, footer, aside';
export const PRELOAD_SCROLL_STEP_RATIO = 0.8;
// Two frames let the reader's IntersectionObserver fire and render.
export const PRELOAD_FRAMES_PER_STOP = 2;
export const PRELOAD_MAX_SCROLL_STOPS = 300;
export const PRELOAD_GROWTH_WAIT_MS = 600;
export const SURVEY_COVER_WAIT_MS = 400;
export const SURVEY_BUDGET_MS = 30_000;
export const MAX_SURVEY_GAP_RATIO = 0.5;
export const MIN_EMPTY_SLOT_HEIGHT_PX = 200;
export const MAX_PAGES_PER_VIEW = 2;
export const MIN_ROW_OVERLAP_RATIO = 0.5;
export const SCROLLABLE_OVERFLOW_VALUES: ReadonlySet<string> = new Set([
  'auto',
  'scroll',
  'overlay'
]);
