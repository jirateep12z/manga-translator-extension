import {
  LEADING_SYMBOLS_PATTERN,
  NEXT_CHAPTER_LABEL_PATTERN
} from '../constants/next-chapter-control';

export function IsNextChapterLabel(label: string): boolean {
  return NEXT_CHAPTER_LABEL_PATTERN.test(
    label.replace(LEADING_SYMBOLS_PATTERN, '')
  );
}
