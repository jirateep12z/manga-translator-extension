import type { ErrorCode } from '@/types/error-code';
import type { TargetLanguage } from '@/types/target-language';
import type { PageOutcome } from './port-messages';

export type QueueStatus =
  | 'idle'
  | 'confirming-series'
  | 'translating'
  | 'paused'
  | 'completed'
  | 'stopped'
  | 'error';

export type PageJobStatus =
  'pending' | 'in_flight' | 'waiting' | 'done' | 'failed' | 'skipped';

export type PageJob = {
  page_id: string;
  page_index: number;
  status: PageJobStatus;
  outcome: PageOutcome | null;
  error_code: ErrorCode | null;
  resend_count: number;
  use_capture: boolean;
};

export type QueueState = {
  status: QueueStatus;
  series_id: string | null;
  chapter_number: string | null;
  target_language: TargetLanguage;
  is_retranslation: boolean;
  is_cache_only: boolean;
  is_preload: boolean;
  is_warming_up: boolean;
  run_started_at_ms: number;
  completed_count: number;
  jobs: PageJob[];
  stop_error_code: ErrorCode | null;
};

export type QueueAction =
  | { type: 'REQUEST_SERIES_CONFIRMATION' }
  | { type: 'CANCEL_SERIES_CONFIRMATION' }
  | {
      type: 'START';
      series_id: string;
      chapter_number: string;
      target_language: TargetLanguage;
      is_retranslation: boolean;
      is_cache_only: boolean;
      is_preload: boolean;
      started_at_ms: number;
      page_ids: string[];
      first_visible_position: number;
    }
  | { type: 'WARM_UP_DONE' }
  | { type: 'PAGE_SENT'; page_index: number }
  | { type: 'PAGE_RESULT'; page_index: number; outcome: PageOutcome }
  | { type: 'PAGE_ERROR'; page_index: number; error_code: ErrorCode }
  | { type: 'PAGE_ABSENT'; page_index: number }
  | { type: 'PORT_DISCONNECTED' }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'STOP' }
  | { type: 'PAGES_FOUND'; page_ids: string[]; takes_late_pages: boolean }
  | { type: 'RETRY_PAGE'; page_index: number; use_capture: boolean }
  | { type: 'RESET' };

export type QueueProgress = {
  total_count: number;
  finished_count: number;
  translated_count: number;
  warning_count: number;
  failed_count: number;
  skipped_count: number;
};
