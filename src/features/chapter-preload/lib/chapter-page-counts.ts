import { IsRecord } from '@/lib/is-record';
import { MAX_RECORDED_PAGE_COUNTS } from '../constants/chapter-preload';

export type ChapterKey = {
  series_id: string;
  chapter_number: string;
  page_hostname: string;
};

export type RecordedPageCount = { page_count: number; recorded_at_ms: number };

// Stored under CHAPTER_PRELOAD_PAGE_COUNTS_KEY, keyed by
// CreateChapterPageCountKey.
export type ChapterPageCounts = Record<string, RecordedPageCount>;

// What storage says about a chapter's pages in the current target language.
export type ChapterPreparation = {
  recorded_page_count: number | null;
  recorded_at_ms: number | null;
  saved_page_indexes: ReadonlySet<number>;
};

type PageCountEntry = [key: string, entry: RecordedPageCount];

function IsRecordedPageCount(value: unknown): value is RecordedPageCount {
  return (
    IsRecord(value) &&
    Number.isInteger(value.page_count) &&
    (value.page_count as number) >= 1 &&
    Number.isFinite(value.recorded_at_ms)
  );
}

function ReadWellFormedEntries(records: unknown): PageCountEntry[] {
  if (!IsRecord(records)) return [];

  return Object.entries(records).filter((entry): entry is PageCountEntry =>
    IsRecordedPageCount(entry[1])
  );
}

function CompareNewestFirst(
  [key_a, entry_a]: PageCountEntry,
  [key_b, entry_b]: PageCountEntry
): number {
  if (entry_a.recorded_at_ms !== entry_b.recorded_at_ms) {
    return entry_b.recorded_at_ms - entry_a.recorded_at_ms;
  }

  if (key_a < key_b) return -1;

  return key_a > key_b ? 1 : 0;
}

// A JSON array, so no field can run into the next one.
export function CreateChapterPageCountKey(chapter: ChapterKey): string {
  return JSON.stringify([
    chapter.series_id,
    chapter.chapter_number,
    chapter.page_hostname
  ]);
}

export function ReadRecordedPageCountEntry(
  records: unknown,
  chapter: ChapterKey
): RecordedPageCount | null {
  if (!IsRecord(records)) return null;

  const entry = records[CreateChapterPageCountKey(chapter)];

  return IsRecordedPageCount(entry)
    ? { page_count: entry.page_count, recorded_at_ms: entry.recorded_at_ms }
    : null;
}

// Returns new records with the chapter's count. Malformed entries are dropped,
// and beyond MAX_RECORDED_PAGE_COUNTS the oldest go first; the new count is
// always kept.
export function AddChapterPageCount(
  records: unknown,
  chapter: ChapterKey,
  page_count: number,
  now_ms: number
): ChapterPageCounts {
  const chapter_key = CreateChapterPageCountKey(chapter);
  const other_entries = ReadWellFormedEntries(records).filter(
    ([key]) => key !== chapter_key
  );
  const kept_entries =
    other_entries.length < MAX_RECORDED_PAGE_COUNTS
      ? other_entries
      : [...other_entries]
          .sort(CompareNewestFirst)
          .slice(0, MAX_RECORDED_PAGE_COUNTS - 1);

  return Object.fromEntries([
    ...kept_entries,
    [chapter_key, { page_count, recorded_at_ms: now_ms }]
  ]);
}

// A chapter is prepared when every page of its record has a saved
// translation, and the page shows no more pages than the record.
export function IsChapterPrepared(
  input: ChapterPreparation & { live_page_count: number }
): boolean {
  const { recorded_page_count } = input;

  if (
    recorded_page_count === null ||
    input.live_page_count > recorded_page_count
  ) {
    return false;
  }

  for (let page_index = 0; page_index < recorded_page_count; page_index++) {
    if (!input.saved_page_indexes.has(page_index)) return false;
  }

  return true;
}
