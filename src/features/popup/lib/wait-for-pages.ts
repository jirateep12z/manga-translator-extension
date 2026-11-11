import type { PageStatus } from '@/features/chapter-translation';
import {
  PAGE_STATUS_POLL_INTERVAL_MS,
  PAGE_STATUS_WAIT_TIMEOUT_MS
} from '../constants/popup';

export type WaitForPagesDependencies = {
  ReadStatus: () => Promise<PageStatus>;
  ScheduleMs: (Callback: () => void, delay_ms: number) => () => void;
  NowMs: () => number;
  OnDone: () => void;
  OnStatus: (status: PageStatus) => void;
};

export function WaitForPages(
  dependencies: WaitForPagesDependencies
): () => void {
  const start_ms = dependencies.NowMs();
  let is_canceled = false;
  let CancelScheduledRead: (() => void) | null = null;

  const HasTimedOut = () =>
    dependencies.NowMs() - start_ms >= PAGE_STATUS_WAIT_TIMEOUT_MS;

  const Finish = () => {
    is_canceled = true;
    dependencies.OnDone();
  };

  const ScheduleNextRead = () => {
    if (HasTimedOut()) {
      Finish();

      return;
    }

    CancelScheduledRead = dependencies.ScheduleMs(
      ReadOnce,
      PAGE_STATUS_POLL_INTERVAL_MS
    );
  };

  function ReadOnce(): void {
    CancelScheduledRead = null;

    dependencies
      .ReadStatus()
      .then(status => {
        if (is_canceled) return;

        dependencies.OnStatus(status);

        if (status.page_count > 0) {
          Finish();

          return;
        }

        ScheduleNextRead();
      })
      .catch(() => {
        if (!is_canceled) ScheduleNextRead();
      });
  }

  ReadOnce();

  return () => {
    is_canceled = true;
    CancelScheduledRead?.();
    CancelScheduledRead = null;
  };
}
