import {
  TITLE_CHAPTER_PATTERNS,
  TITLE_FALLBACK_CHAPTER_PATTERNS
} from '../constants/chapter-patterns';
import { MAX_INCOMING_URL_LENGTH } from '../constants/series-detection';
import type { PageInfo } from '../types/page-info';
import { NormalizeChapterNumber } from './normalize-chapter-number';
import {
  FindChapterSegment,
  FindRootChapterIdIndex,
  SplitPathSegments
} from './path-segments';

const URL_CHAPTER_PREFIX = 'url:';
const MAX_ROOT_CHAPTER_NUMBER_DIGITS = 5;

export type DetectedChapterNumber = {
  chapter_number: string | null;
  is_from_title: boolean;
};

export type RootChapterIdPlacement = 'path-end' | 'before-page';

function FindTitleChapterNumber(
  title_candidates: string[],
  patterns: readonly RegExp[]
): string | null {
  for (const title of title_candidates) {
    const normalized_title = title.normalize('NFKC');

    for (const pattern of patterns) {
      const match = pattern.exec(normalized_title);

      if (match) return NormalizeChapterNumber(match[1], match[2]);
    }
  }

  return null;
}

function ExtractTitleChapterNumber(title_candidates: string[]): string | null {
  return (
    FindTitleChapterNumber(title_candidates, TITLE_CHAPTER_PATTERNS) ??
    FindTitleChapterNumber(title_candidates, TITLE_FALLBACK_CHAPTER_PATTERNS)
  );
}

function IsPlausibleChapterNumber(chapter_number: string): boolean {
  return chapter_number.split('.')[0].length <= MAX_ROOT_CHAPTER_NUMBER_DIGITS;
}

export function DetectChapterNumber(
  pathname: string,
  title_candidates: string[]
): DetectedChapterNumber {
  const { decoded_segments } = SplitPathSegments(pathname);
  const url_number =
    FindChapterSegment(decoded_segments)?.chapter_number ?? null;
  const has_root_chapter_id = FindRootChapterIdIndex(decoded_segments) !== null;

  if (url_number !== null && !has_root_chapter_id) {
    return { chapter_number: url_number, is_from_title: false };
  }

  const title_number = ExtractTitleChapterNumber(title_candidates);

  if (title_number !== null) {
    return { chapter_number: title_number, is_from_title: true };
  }

  return {
    chapter_number:
      url_number !== null && IsPlausibleChapterNumber(url_number)
        ? url_number
        : null,
    is_from_title: false
  };
}

export function ExtractChapterNumber(
  pathname: string,
  title_candidates: string[]
): string | null {
  return DetectChapterNumber(pathname, title_candidates).chapter_number;
}

export function FindRootChapterIdPlacement(
  pathname: string
): RootChapterIdPlacement | null {
  const { decoded_segments } = SplitPathSegments(pathname);
  const id_index = FindRootChapterIdIndex(decoded_segments);

  if (id_index === null) return null;

  return id_index === decoded_segments.length - 1 ? 'path-end' : 'before-page';
}

export function IsUrlChapterNumber(chapter_number: string): boolean {
  return chapter_number.startsWith(URL_CHAPTER_PREFIX);
}

/** Falls back to `url:<pathname>`, capped so the stored key stays importable. */
export function ResolveChapterNumber(
  page_info: Pick<PageInfo, 'chapter_number' | 'pathname'>
): string {
  if (page_info.chapter_number !== null) return page_info.chapter_number;

  return Array.from(`${URL_CHAPTER_PREFIX}${page_info.pathname}`)
    .slice(0, MAX_INCOMING_URL_LENGTH)
    .join('');
}
