import {
  CACHE_ONLY_STATUS_LABEL,
  QUEUE_STATUS_LABELS
} from '../constants/panel';
import type { QueueProgress, QueueState } from '../types/queue';

const URL_CHAPTER_PREFIX = 'url:';
const UNKNOWN_CHAPTER_LABEL = 'Ch. ?';

export function FormatMatchPercent(score: number): number {
  return Math.round(score * 100);
}

function IsKnownChapterNumber(
  chapter_number: string | null
): chapter_number is string {
  return (
    chapter_number !== null && !chapter_number.startsWith(URL_CHAPTER_PREFIX)
  );
}

export function FormatChapterLabel(
  chapter_number: string | null,
  detected_chapter_number: string | null = null
): string {
  if (IsKnownChapterNumber(chapter_number)) return `Ch. ${chapter_number}`;

  if (IsKnownChapterNumber(detected_chapter_number)) {
    return `Ch. ${detected_chapter_number}`;
  }

  return UNKNOWN_CHAPTER_LABEL;
}

export function FormatProgressText(
  progress: QueueProgress,
  is_cache_only = false
): {
  counter_text: string;
  summary_text: string;
} {
  const counter_text = `${progress.finished_count} / ${progress.total_count} pages`;

  if (is_cache_only) {
    return {
      counter_text,
      summary_text: `${progress.translated_count} of ${progress.total_count} pages from saved translations`
    };
  }

  const summary_parts = [
    `${progress.translated_count} translated`,
    `${progress.failed_count} failed`,
    ...(progress.warning_count > 0
      ? [`${progress.warning_count} with warnings`]
      : []),
    ...(progress.skipped_count > 0
      ? [`${progress.skipped_count} skipped (page not shown)`]
      : [])
  ];

  return { counter_text, summary_text: summary_parts.join(', ') };
}

export function ResolveQueueStatusLabel(
  queue_state: Pick<QueueState, 'status' | 'is_cache_only'>
): string {
  return queue_state.status === 'translating' && queue_state.is_cache_only
    ? CACHE_ONLY_STATUS_LABEL
    : QUEUE_STATUS_LABELS[queue_state.status];
}
