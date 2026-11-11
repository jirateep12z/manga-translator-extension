import type { QueueState } from '@/features/chapter-translation';

function IsRunningFullRun(
  run: Pick<QueueState, 'status' | 'is_cache_only'>
): boolean {
  return (
    (run.status === 'translating' || run.status === 'paused') &&
    !run.is_cache_only
  );
}

// Returns the series to cancel, or null.
export function ShouldCancelChapterPreload(
  previous: Pick<QueueState, 'status' | 'is_cache_only'>,
  current: Pick<
    QueueState,
    'status' | 'is_cache_only' | 'is_preload' | 'series_id' | 'completed_count'
  >,
  has_next_page_pick: boolean
): string | null {
  if (
    current.status !== 'translating' ||
    current.is_cache_only ||
    current.is_preload ||
    current.series_id === null ||
    (has_next_page_pick && current.completed_count > 0) ||
    IsRunningFullRun(previous)
  ) {
    return null;
  }

  return current.series_id;
}
