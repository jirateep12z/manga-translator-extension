import { IsFiniteChapterNumber } from '@/features/chapter-preload';
import type {
  QueueState,
  QueueStatus,
  SeriesState
} from '@/features/chapter-translation';

export function ShouldRecordChapterPageCount(input: {
  previous_status: QueueStatus;
  queue_state: Pick<
    QueueState,
    'status' | 'is_preload' | 'series_id' | 'chapter_number'
  >;
  series_state: SeriesState | null;
  has_scrolled_through: boolean;
  is_paged_reader: boolean;
  page_count: number;
}): boolean {
  const { queue_state, series_state } = input;

  return (
    input.previous_status !== 'completed' &&
    queue_state.status === 'completed' &&
    !queue_state.is_preload &&
    series_state?.status === 'bound' &&
    series_state.series_id === queue_state.series_id &&
    IsFiniteChapterNumber(queue_state.chapter_number) &&
    input.has_scrolled_through &&
    !input.is_paged_reader &&
    input.page_count >= 1
  );
}
