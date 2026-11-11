import { IsFiniteChapterNumber } from '@/features/chapter-preload';
import type {
  QueueState,
  QueueStatus,
  SeriesState
} from '@/features/chapter-translation';

type PreloadRequestInput = {
  queue_state: Pick<
    QueueState,
    'status' | 'is_cache_only' | 'is_preload' | 'series_id' | 'chapter_number'
  >;
  series_state: SeriesState | null;
};

export function CanRequestChapterPreload(input: PreloadRequestInput): boolean {
  const { queue_state, series_state } = input;

  return (
    queue_state.status === 'completed' &&
    !queue_state.is_cache_only &&
    !queue_state.is_preload &&
    series_state?.status === 'bound' &&
    series_state.is_auto_translate_enabled &&
    series_state.series_id === queue_state.series_id &&
    IsFiniteChapterNumber(queue_state.chapter_number)
  );
}

export function ShouldRequestChapterPreload(
  input: PreloadRequestInput & {
    previous_status: QueueStatus;
    completed_count: number;
    has_next_page_pick: boolean;
  }
): boolean {
  return (
    input.previous_status !== 'completed' &&
    (!input.has_next_page_pick || input.completed_count === 1) &&
    CanRequestChapterPreload(input)
  );
}
