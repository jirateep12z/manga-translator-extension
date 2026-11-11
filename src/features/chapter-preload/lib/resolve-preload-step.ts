import type { PageStatus } from '@/features/chapter-translation';
import {
  MAX_PAGE_TURNS,
  NAVIGATION_TIMEOUT_MS,
  PAGE_STABLE_MS,
  PAGE_TURN_WAIT_MS,
  PAGE_WAIT_TIMEOUT_MS,
  RUN_TIMEOUT_MS
} from '../constants/chapter-preload';
import type {
  ChapterFinishReason,
  ChapterPreloadSession,
  PreloadStepDecision
} from '../types/chapter-preload';
import { IsExpectedChapterArrival } from './is-expected-chapter-arrival';

type ChapterFinish = {
  was_skipped: boolean;
  page_count_to_record: number | null;
  is_next_chapter_open: boolean;
  finish_reason: ChapterFinishReason | null;
};

const UNTURNED_FINISH: Omit<ChapterFinish, 'was_skipped'> = {
  page_count_to_record: null,
  is_next_chapter_open: false,
  finish_reason: null
};

const UNTURNED_CHAPTER_FIELDS: Pick<
  ChapterPreloadSession,
  | 'page_turn_count'
  | 'run_page_count_before_turn'
  | 'turn_page_url'
  | 'turn_outcome'
> = {
  page_turn_count: 0,
  run_page_count_before_turn: 0,
  turn_page_url: null,
  turn_outcome: 'pending'
};

function Wait(session: ChapterPreloadSession): PreloadStepDecision {
  return { kind: 'wait', session };
}

function Stop(
  session: ChapterPreloadSession,
  reason: Extract<PreloadStepDecision, { kind: 'stop' }>['reason']
): PreloadStepDecision {
  return { kind: 'stop', reason, session };
}

function IsElapsed(
  session: ChapterPreloadSession,
  now_ms: number,
  limit_ms: number
): boolean {
  return now_ms - session.step_started_at_ms >= limit_ms;
}

function ResolveAtSource(
  session: ChapterPreloadSession,
  status: PageStatus | null,
  now_ms: number
): PreloadStepDecision {
  const arrival = IsExpectedChapterArrival({
    status,
    series_id: session.series_id,
    source_hostname: session.source_hostname,
    expected: {
      is_source: true,
      chapter_number: session.source_chapter_number
    },
    departed_page_url: null
  });

  if (arrival === 'arrived' && status !== null) {
    return {
      kind: 'send-go-next',
      session: {
        ...session,
        step: 'moving',
        departed_page_url: status.page_url,
        step_started_at_ms: now_ms
      }
    };
  }

  if (arrival === 'wrong-chapter') return Stop(session, 'wrong-chapter');

  return IsElapsed(session, now_ms, NAVIGATION_TIMEOUT_MS)
    ? Stop(session, 'timeout')
    : Wait(session);
}

function ArriveAtChapter(
  session: ChapterPreloadSession,
  status: PageStatus,
  now_ms: number
): ChapterPreloadSession {
  return {
    ...session,
    ...UNTURNED_CHAPTER_FIELDS,
    step: 'waiting-pages',
    step_started_at_ms: now_ms,
    current_chapter_number: status.chapter_number,
    stable_page_count: status.page_count,
    stable_since_ms: now_ms,
    has_revealed_pages: false,
    has_complete_page_count: false
  };
}

function ResolveMoving(
  session: ChapterPreloadSession,
  status: PageStatus | null,
  now_ms: number
): PreloadStepDecision {
  const arrival = IsExpectedChapterArrival({
    status,
    series_id: session.series_id,
    source_hostname: session.source_hostname,
    expected: {
      is_source: false,
      previous_chapter_number: session.previous_chapter_number
    },
    departed_page_url: session.departed_page_url
  });

  if (arrival === 'arrived' && status !== null) {
    return Wait(ArriveAtChapter(session, status, now_ms));
  }

  if (arrival === 'wrong-chapter') {
    return Stop(session, 'next-chapter-not-opened');
  }

  return IsElapsed(session, now_ms, NAVIGATION_TIMEOUT_MS)
    ? Stop(session, 'next-chapter-not-opened')
    : Wait(session);
}

function ResolveWaitingPages(
  session: ChapterPreloadSession,
  status: PageStatus | null,
  now_ms: number,
  is_current_chapter_prepared: boolean
): PreloadStepDecision {
  const is_count_changed =
    status !== null && status.page_count !== session.stable_page_count;

  if (
    status !== null &&
    status.page_count > 0 &&
    is_current_chapter_prepared &&
    !session.has_revealed_pages
  ) {
    return FinishChapter(session, status, now_ms, {
      ...UNTURNED_FINISH,
      was_skipped: true
    });
  }

  // A reader may add page images only near the viewport, so the tab scrolls
  // through the chapter once before the page count may settle.
  if (status !== null && status.page_count > 0 && !session.has_revealed_pages) {
    return {
      kind: 'send-reveal',
      session: { ...session, has_revealed_pages: true }
    };
  }

  if (
    status !== null &&
    !is_count_changed &&
    status.page_count > 0 &&
    now_ms - session.stable_since_ms >= PAGE_STABLE_MS
  ) {
    return {
      kind: 'send-start',
      session: {
        ...session,
        step: 'translating',
        has_seen_run: false,
        step_started_at_ms: now_ms
      }
    };
  }

  if (IsElapsed(session, now_ms, PAGE_WAIT_TIMEOUT_MS)) {
    return Stop(session, 'no-pages');
  }

  return is_count_changed
    ? Wait({
        ...session,
        stable_page_count: status.page_count,
        stable_since_ms: now_ms
      })
    : Wait(session);
}

function FinishChapter(
  session: ChapterPreloadSession,
  status: PageStatus,
  now_ms: number,
  finish: ChapterFinish
): PreloadStepDecision {
  const chapter_number =
    session.current_chapter_number ?? status.chapter_number ?? '';
  const prepared_chapter_numbers = [
    ...session.prepared_chapter_numbers,
    chapter_number
  ];
  const is_last =
    prepared_chapter_numbers.length >= session.target_chapter_count;
  const finished_session: ChapterPreloadSession = {
    ...session,
    prepared_chapter_numbers,
    previous_chapter_number: chapter_number
  };
  const is_turning_back =
    !finish.is_next_chapter_open && session.page_turn_count > 0;
  const next_session = finish.is_next_chapter_open
    ? ArriveAtChapter(finished_session, status, now_ms)
    : {
        ...finished_session,
        step: is_turning_back ? ('turning-back' as const) : ('moving' as const),
        current_chapter_number: null,
        departed_page_url: status.page_url,
        step_started_at_ms: now_ms
      };

  return {
    kind: 'chapter-finished',
    is_last,
    ...finish,
    is_turning_back,
    session: is_last && !is_turning_back ? finished_session : next_session
  };
}

function ResolveTranslating(
  session: ChapterPreloadSession,
  status: PageStatus | null,
  now_ms: number,
  has_next_page_pick: boolean
): PreloadStepDecision {
  if (status !== null) {
    const { queue_status, is_preload_run } = status;

    if (
      is_preload_run &&
      (queue_status === 'translating' || queue_status === 'paused')
    ) {
      if (IsElapsed(session, now_ms, RUN_TIMEOUT_MS)) {
        return Stop(session, 'timeout');
      }

      // The same object means "unchanged", so the caller skips the write.
      return Wait(
        session.has_seen_run ? session : { ...session, has_seen_run: true }
      );
    }

    if (is_preload_run && queue_status === 'completed') {
      return has_next_page_pick || status.is_paged_reader
        ? ResolveCompletedTurnableRun(session, status, now_ms)
        : FinishChapter(session, status, now_ms, {
            ...UNTURNED_FINISH,
            was_skipped: false
          });
    }

    // Start returned early on its own guards.
    if (queue_status === 'idle' && !session.has_seen_run) {
      return Stop(session, 'start-refused');
    }

    return Stop(session, 'run-ended');
  }

  return IsElapsed(session, now_ms, RUN_TIMEOUT_MS)
    ? Stop(session, 'timeout')
    : Wait(session);
}

function ResolveCompletedTurnableRun(
  session: ChapterPreloadSession,
  status: PageStatus,
  now_ms: number
): PreloadStepDecision {
  if (session.page_turn_count >= MAX_PAGE_TURNS) {
    return FinishChapter(session, status, now_ms, {
      ...UNTURNED_FINISH,
      was_skipped: false,
      finish_reason: 'turn-limit'
    });
  }

  return {
    kind: 'send-turn',
    session: {
      ...session,
      step: 'turning-pages',
      step_started_at_ms: now_ms,
      page_turn_count: session.page_turn_count + 1,
      run_page_count_before_turn: status.run_page_count,
      turn_page_url: status.page_url,
      turn_outcome: 'pending'
    }
  };
}

function ReadRecordableCount(session: ChapterPreloadSession): number | null {
  return session.page_turn_count > 1
    ? session.run_page_count_before_turn
    : null;
}

function FinishTurnedChapter(
  session: ChapterPreloadSession,
  status: PageStatus,
  now_ms: number,
  finish_reason: ChapterFinishReason
): PreloadStepDecision {
  return FinishChapter(session, status, now_ms, {
    was_skipped: false,
    page_count_to_record:
      finish_reason === 'not-turned' ? null : ReadRecordableCount(session),
    is_next_chapter_open: finish_reason === 'next-chapter-opened',
    finish_reason
  });
}

function ResolveTurningPages(
  session: ChapterPreloadSession,
  status: PageStatus | null,
  now_ms: number
): PreloadStepDecision {
  if (status === null) {
    return IsElapsed(session, now_ms, PAGE_WAIT_TIMEOUT_MS)
      ? Stop(session, 'timeout')
      : Wait(session);
  }

  const arrival = IsExpectedChapterArrival({
    status,
    series_id: session.series_id,
    source_hostname: session.source_hostname,
    expected: {
      is_source: false,
      previous_chapter_number:
        session.current_chapter_number ?? session.previous_chapter_number
    },
    departed_page_url: session.turn_page_url
  });

  if (arrival === 'arrived') {
    return FinishTurnedChapter(session, status, now_ms, 'next-chapter-opened');
  }

  if (arrival === 'wrong-chapter') return Stop(session, 'wrong-chapter');

  if (status.page_url !== session.turn_page_url) {
    return IsElapsed(session, now_ms, NAVIGATION_TIMEOUT_MS)
      ? Stop(session, 'left-chapter')
      : Wait(session);
  }

  if (session.turn_outcome === 'not-found') {
    return FinishTurnedChapter(session, status, now_ms, 'next-page-missing');
  }

  if (session.turn_outcome === 'not-turned') {
    return FinishTurnedChapter(session, status, now_ms, 'not-turned');
  }

  if (status.run_page_count > session.run_page_count_before_turn) {
    return Wait({
      ...session,
      step: 'translating',
      has_seen_run: true,
      step_started_at_ms: now_ms
    });
  }

  return IsElapsed(session, now_ms, PAGE_TURN_WAIT_MS)
    ? FinishTurnedChapter(session, status, now_ms, 'no-new-page')
    : Wait(session);
}

function ResolveTurningBack(
  session: ChapterPreloadSession,
  status: PageStatus | null,
  now_ms: number
): PreloadStepDecision {
  if (status === null) {
    return IsElapsed(session, now_ms, PAGE_WAIT_TIMEOUT_MS)
      ? Stop(session, 'timeout')
      : Wait(session);
  }

  const has_left_chapter = status.page_url !== session.departed_page_url;

  if (!has_left_chapter && session.page_turn_count > 0) {
    return {
      kind: 'send-turn-back',
      session: {
        ...session,
        page_turn_count: session.page_turn_count - 1,
        step_started_at_ms: now_ms
      }
    };
  }

  if (session.prepared_chapter_numbers.length >= session.target_chapter_count) {
    return Stop(session, 'done');
  }

  return has_left_chapter
    ? Stop(session, 'left-chapter')
    : {
        kind: 'send-go-next',
        session: { ...session, step: 'moving', step_started_at_ms: now_ms }
      };
}

// Decides the next step of a preload session from the latest page status.
// The caller stores the returned session before acting.
export function ResolvePreloadStep(
  session: ChapterPreloadSession,
  status: PageStatus | null,
  now_ms: number,
  is_current_chapter_prepared = false,
  has_next_page_pick = false
): PreloadStepDecision {
  switch (session.step) {
    case 'opening':
      return Wait(session);
    case 'at-source':
      return ResolveAtSource(session, status, now_ms);
    case 'moving':
      return ResolveMoving(session, status, now_ms);
    case 'waiting-pages':
      return ResolveWaitingPages(
        session,
        status,
        now_ms,
        is_current_chapter_prepared
      );
    case 'translating':
      return ResolveTranslating(session, status, now_ms, has_next_page_pick);
    case 'turning-pages':
      return ResolveTurningPages(session, status, now_ms);
    case 'turning-back':
      return ResolveTurningBack(session, status, now_ms);
  }
}
