import type {
  ControlActions,
  ControlKind
} from '../types/next-chapter-control';

export const NEXT_CHAPTER_CONTROL_KEY_PREFIX = 'next_chapter_control:';
export const NEXT_PAGE_CONTROL_KEY_PREFIX = 'next_page_control:';
export const CONTROL_KEY_PREFIX_BY_KIND: Readonly<Record<ControlKind, string>> =
  {
    'next-chapter': NEXT_CHAPTER_CONTROL_KEY_PREFIX,
    'next-page': NEXT_PAGE_CONTROL_KEY_PREFIX
  };
export const CONTROL_ACTIONS_BY_KIND: Readonly<
  Record<ControlKind, ControlActions>
> = {
  'next-chapter': {
    get: 'get-next-chapter-control',
    save: 'save-next-chapter-control',
    remove: 'remove-next-chapter-control'
  },
  'next-page': {
    get: 'get-next-page-control',
    save: 'save-next-page-control',
    remove: 'remove-next-page-control'
  }
};
export const NEXT_CHAPTER_CONTROL_LOG_TAG = '[content] next-chapter-control';
export const DECIMAL_DIGIT_PATTERN = /\p{Nd}/u;
export const MAX_SELECTOR_LENGTH = 1000;
export const MAX_CONTROL_LABEL_LENGTH = 80;
export const MAX_STABLE_TOKEN_LENGTH = 40;
export const MAX_SELECTOR_ANCESTOR_DEPTH = 5;
export const TEST_HIGHLIGHT_MS = 2000;
export const PICKABLE_CONTROL_SELECTOR =
  'a[href], button, [role="button"], [role="link"]';
export const KEYBOARD_CANDIDATE_SELECTOR =
  'a[href], button, [role="button"], [role="link"], [onclick], [tabindex]';

export const SAVE_FAILED_TEXT =
  'Could not save this button. Try picking it again.';
export const TEST_NOT_FOUND_TEXT = 'Not found on this page.';
export const NOT_PICKED_TEXT =
  'Pick the next-chapter button to prepare next chapters.';
export const CONTROL_NOT_FOUND_TEXT =
  'No next-chapter button was found. If this is the latest chapter, there is nothing to prepare.';
export const CHAPTER_NOT_OPENED_TEXT =
  'The saved button did not open the next chapter.';

export const NEXT_PAGE_LEFT_CHAPTER_TEXT =
  'Turning the page left the chapter, so preparing stopped. If this is not the latest chapter, pick the next-page button.';

export const PICKING_HINT_TEXT_BY_KIND: Readonly<Record<ControlKind, string>> =
  {
    'next-chapter': 'Click the next-chapter button · Esc to cancel',
    'next-page': 'Click the next-page button · Esc to cancel'
  };
export const CONTROL_NAME_BY_KIND: Readonly<Record<ControlKind, string>> = {
  'next-chapter': 'Next-chapter button',
  'next-page': 'Next-page button'
};
export const CONTROL_NOUN_BY_KIND: Readonly<Record<ControlKind, string>> = {
  'next-chapter': 'the next-chapter button',
  'next-page': 'the next-page button'
};
export const NEXT_PAGE_HINT_TEXT =
  'Only needed on readers that show one page at a time.';
export const ARROW_KEYS_USED_TEXT = 'Arrow keys are used instead.';
export const PRELOAD_OFF_TEXT = 'Preparing next chapters is off in Settings.';
export const USE_FOUND_CONTROL_NAME = 'Use the found next-chapter button';
export const LEADING_SYMBOLS_PATTERN = /^[^\p{L}\p{N}]+/u;
export const NEXT_CHAPTER_LABEL_PATTERN =
  /^(?:(?:go to |read )?next ?(?:chapter|episode|(?:ch|ep)(?!\p{L}))|ตอนต่อไป|ตอนถัดไป|บทต่อไป|บทถัดไป)/iu;
export const NEXT_PAGE_WORD_PATTERN = /page|หน้า/iu;
export const WEB_LINK_PROTOCOLS: ReadonlySet<string> = new Set([
  'http:',
  'https:'
]);
export const NEW_TAB_REFUSED_TEXT =
  'This button opens a new tab, so it cannot be used. Pick another one.';
export const PICKER_POINTER_EVENT_TYPES = [
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'click',
  'dblclick',
  'auxclick',
  'contextmenu',
  'touchstart',
  'touchend'
] as const;
export const WHEEL_LINE_HEIGHT_PX = 16;
export const TAP_MAX_MOVE_PX = 10;
export const HIGHLIGHT_OUTSET_PX = 4;
