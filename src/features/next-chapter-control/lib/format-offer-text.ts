import { PRELOAD_OFF_TEXT } from '../constants/next-chapter-control';

export function FormatFoundText(label: string): string {
  return `Found "${label}".`;
}

export function FormatPreparationText(preload_chapter_count: number): string {
  if (preload_chapter_count === 0) return PRELOAD_OFF_TEXT;

  return preload_chapter_count === 1
    ? 'Use it to prepare the next chapter.'
    : `Use it to prepare the next ${preload_chapter_count} chapters.`;
}
