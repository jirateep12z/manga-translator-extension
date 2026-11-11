export type ScannerAction = 'reset' | 'restart' | 'rescan';

type TitleAnnouncement = 'none' | 'first-number' | 'new-chapter';

export type ChapterTracker = {
  chapter_number: string | null;
  shown_number: string | null;
  title_announcement: TitleAnnouncement;
};

export type ChapterChange = {
  tracker: ChapterTracker;
  is_chapter_changed: boolean;
  scanner_action: ScannerAction;
};

const PAGE_NUMBER_SUFFIX_PATTERN = /^\/\d+$/;

export function CreateChapterTracker(
  chapter_number: string | null
): ChapterTracker {
  return {
    chapter_number,
    shown_number: chapter_number,
    title_announcement: 'none'
  };
}

function ReadPathKey(url: string): string {
  const { origin, pathname } = new URL(url);

  return `${origin}${pathname.replace(/\/+$/, '')}`;
}

function IsPageSuffix(path_key: string, longer_path_key: string): boolean {
  return (
    longer_path_key.startsWith(path_key) &&
    PAGE_NUMBER_SUFFIX_PATTERN.test(longer_path_key.slice(path_key.length))
  );
}

function IsSameChapterPath(previous_url: string, next_url: string): boolean {
  const previous_key = ReadPathKey(previous_url);
  const next_key = ReadPathKey(next_url);

  return (
    previous_key === next_key ||
    IsPageSuffix(previous_key, next_key) ||
    IsPageSuffix(next_key, previous_key)
  );
}

function IsParentPath(previous_url: string, next_url: string): boolean {
  return ReadPathKey(next_url).startsWith(`${ReadPathKey(previous_url)}/`);
}

export function TrackUrlChange(
  tracker: ChapterTracker,
  input: {
    previous_url: string;
    next_url: string;
    detected_number: string | null;
    is_from_title: boolean;
  }
): ChapterChange {
  const { previous_url, next_url, detected_number, is_from_title } = input;
  const { title_announcement } = tracker;
  const is_same_number =
    detected_number !== null && detected_number === tracker.shown_number;

  if (is_same_number && IsSameChapterPath(previous_url, next_url)) {
    return {
      tracker: { ...tracker, title_announcement: 'none' },
      is_chapter_changed: true,
      scanner_action: 'restart'
    };
  }

  const was_scanner_reset =
    is_same_number && title_announcement === 'new-chapter';
  const was_announced =
    was_scanner_reset ||
    (title_announcement === 'first-number' &&
      IsParentPath(previous_url, next_url));
  const is_unsettled = is_from_title && is_same_number && !was_announced;

  return {
    tracker: {
      chapter_number: is_unsettled ? null : detected_number,
      shown_number: detected_number,
      title_announcement: 'none'
    },
    is_chapter_changed: true,
    scanner_action: was_scanner_reset ? 'rescan' : 'reset'
  };
}

export function TrackTitleChange(
  tracker: ChapterTracker,
  input: { live_number: string | null; title_number: string | null }
): ChapterChange {
  const { live_number, title_number } = input;
  const is_old_heading =
    tracker.chapter_number === null &&
    live_number === tracker.shown_number &&
    live_number !== title_number;

  if (
    live_number === null ||
    live_number === tracker.chapter_number ||
    is_old_heading
  ) {
    return {
      tracker: { ...tracker, shown_number: live_number },
      is_chapter_changed: false,
      scanner_action: 'rescan'
    };
  }

  const is_new_chapter = tracker.chapter_number !== null;

  return {
    tracker: {
      chapter_number: live_number,
      shown_number: live_number,
      title_announcement: is_new_chapter ? 'new-chapter' : 'first-number'
    },
    is_chapter_changed: true,
    scanner_action: is_new_chapter ? 'reset' : 'rescan'
  };
}
