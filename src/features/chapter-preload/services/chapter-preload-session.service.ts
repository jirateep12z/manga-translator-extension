import type { PageStatus } from '@/features/chapter-translation';
import { IsSiteEnabled } from '@/features/settings';
import { IsRecord } from '@/lib/is-record';
import { ReadHttpUrl } from '@/lib/read-http-url';
import {
  PAGE_REVEAL_TIMEOUT_MS,
  TAB_MESSAGE_TIMEOUT_MS
} from '../constants/chapter-preload';
import { IsFiniteChapterNumber } from '../lib/chapter-number';
import {
  IsChapterPrepared,
  type ChapterKey,
  type ChapterPreparation
} from '../lib/chapter-page-counts';
import { IsPreloadPageStatus } from '../lib/chapter-preload-guards';
import { IsChapterInPreloadSession } from '../lib/is-chapter-in-preload-session';
import {
  HasNextPagePick,
  IsCountRecordedBeforePick,
  ReadUnturnedWriteSkipReason,
  type NextPagePickLookup
} from '../lib/next-page-pick-lookup';
import { RebasePreloadSession } from '../lib/rebase-preload-session';
import { ResolveGoToNextEndReason } from '../lib/resolve-go-to-next-end-reason';
import { IsPreloadStartRefusal } from '../lib/resolve-preload-start-refusal';
import { ResolvePreloadStep } from '../lib/resolve-preload-step';
import type {
  ChapterPreloadSession,
  ChapterPreloadStatus,
  OpenedChapter,
  PreloadEndReason,
  PreloadRevealOutcome,
  PreloadStartRefusal,
  PreloadStepDecision,
  TurnOutcome,
  TurnPageRefusal
} from '../types/chapter-preload';

// chapter_count 0 means the setting is Off.
export type PreloadSettings = {
  is_enabled: boolean;
  chapter_count: number;
  enabled_hostnames: string[];
};

const OFF_PRELOAD_SETTINGS: PreloadSettings = {
  is_enabled: false,
  chapter_count: 0,
  enabled_hostnames: []
};

export type ChapterPreloadDependencies = {
  CreateWindow: (url: string) => Promise<{ window_id: number; tab_id: number }>;
  RemoveWindow: (window_id: number) => Promise<void>;
  IsWindowMinimized: (window_id: number) => Promise<boolean>;
  MinimizeWindow: (window_id: number) => Promise<void>;
  // Shows the window in front, so its page runs animation frames.
  RestoreWindow: (window_id: number) => Promise<void>;
  SendTabMessage: (
    tab_id: number,
    message: { action: string }
  ) => Promise<unknown>;
  ReadPreloadSettings: () => Promise<PreloadSettings>;
  ReadStoredSession: () => Promise<ChapterPreloadSession | null>;
  WriteStoredSession: (session: ChapterPreloadSession | null) => Promise<void>;
  ReadChapterPreparation: (chapter: ChapterKey) => Promise<ChapterPreparation>;
  WriteChapterPageCount: (
    chapter: ChapterKey,
    page_count: number
  ) => Promise<void>;
  ReadNextPagePickedAt: (hostname: string) => Promise<number | null>;
  StartTicker: (OnTick: () => void) => () => void;
  NowMs: () => number;
  CreateSessionId: () => string;
};

export type PreloadRequest = {
  series_id: string;
  chapter_number: string;
  source_tab_id: number;
  source_window_id: number;
  source_url: string;
};

export type ChapterPreloadManager = {
  RequestPreload: (request: PreloadRequest) => Promise<boolean>;
  // opened_chapter is the chapter of the run that asks; null when it is not
  // known.
  CancelPreload: (
    series_id: string,
    sender_window_id: number | null,
    opened_chapter: OpenedChapter | null
  ) => Promise<boolean>;
  Tick: () => Promise<void>;
  HandleTabRemoved: (tab_id: number) => Promise<void>;
  HandleWindowRemoved: (window_id: number) => Promise<void>;
  HandleWindowFocusChanged: (window_id: number) => Promise<void>;
  CleanUpAfterRestart: () => Promise<void>;
  RecordChapterPageCount: (
    chapter: ChapterKey,
    page_count: number
  ) => Promise<boolean>;
  // Waits for a window being created, so its tab cannot ask too early.
  IsPreloadTab: (tab_id: number, window_id: number) => Promise<boolean>;
  ReadSession: () => ChapterPreloadSession | null;
};

const LOG_TAG = '[background] chapter-preload';
const REVEAL_OUTCOMES: ReadonlySet<unknown> = new Set<PreloadRevealOutcome>([
  'revealed',
  'partial',
  'not-visible'
]);
const TURN_PAGE_REFUSALS: ReadonlySet<unknown> = new Set<TurnPageRefusal>([
  'not-picked',
  'not-found',
  'not-ready'
]);

type LastPageStatus = Pick<
  PageStatus,
  'chapter_number' | 'page_count' | 'queue_status' | 'is_preload_run'
>;

type EndDetail = {
  // command: the page refused a command; step: a step rule stopped the
  // session; event: a message or browser event ended it.
  source: 'command' | 'step' | 'event';
  refusal: PreloadStartRefusal | null;
};

function IsAccepted(response: unknown): boolean {
  return IsRecord(response) && response.accepted === true;
}

// Only known refusal names reach the log, never text from the page.
function ReadRefusal(response: unknown): PreloadStartRefusal | null {
  return IsRecord(response) && IsPreloadStartRefusal(response.reason)
    ? response.reason
    : null;
}

function ReadTurnRefusal(response: unknown): TurnPageRefusal | null {
  return IsRecord(response) && TURN_PAGE_REFUSALS.has(response.reason)
    ? (response.reason as TurnPageRefusal)
    : null;
}

function ReadTurnOutcome(response: unknown): TurnOutcome {
  if (IsAccepted(response)) return 'clicked';

  return ReadTurnRefusal(response) === 'not-found' ? 'not-found' : 'not-turned';
}

// Only known outcome names reach the log, never text from the page.
function ReadRevealOutcome(
  response: unknown
): PreloadRevealOutcome | 'no-answer' {
  return IsAccepted(response) &&
    IsRecord(response) &&
    REVEAL_OUTCOMES.has(response.outcome)
    ? (response.outcome as PreloadRevealOutcome)
    : 'no-answer';
}

// Drives one preload session at a time. Chrome APIs are
// injected so the rules can be tested without a browser.
export function CreateChapterPreloadManager(
  dependencies: ChapterPreloadDependencies
): ChapterPreloadManager {
  let session: ChapterPreloadSession | null = null;
  let last_status: LastPageStatus | null = null;
  let StopTicker: (() => void) | null = null;
  let is_tick_pending = false;
  let operation_chain: Promise<unknown> = Promise.resolve();
  // Settles once the window that StartSession is creating is in the session,
  // or its creation failed.
  let pending_window_creation: Promise<void> = Promise.resolve();
  // Windows that the manager removes itself, so onRemoved ignores them.
  const self_removed_window_ids = new Set<number>();

  function RunSerially<T>(
    operation: () => Promise<T>,
    fallback: T
  ): Promise<T> {
    const result = operation_chain.then(operation).catch((error: unknown) => {
      console.warn(LOG_TAG, {
        event: 'command-failed',
        session_id: session?.session_id ?? null,
        error
      });

      return fallback;
    });

    operation_chain = result;

    return result;
  }

  function IsCurrent(session_id: string): boolean {
    return session?.session_id === session_id;
  }

  async function SaveSession(
    next_session: ChapterPreloadSession
  ): Promise<void> {
    session = next_session;
    await dependencies.WriteStoredSession(next_session);
  }

  // A tab that never answers, such as a frozen one, counts as no answer
  // after timeout_ms, so the serial queue cannot stall.
  async function SendTabMessageWithTimeout(
    tab_id: number,
    message: { action: string },
    timeout_ms: number = TAB_MESSAGE_TIMEOUT_MS
  ): Promise<unknown> {
    let timeout_id: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>(resolve => {
      timeout_id = setTimeout(() => resolve(null), timeout_ms);
    });

    try {
      // Promise.resolve().then turns a synchronous throw into a rejection.
      return await Promise.race([
        Promise.resolve()
          .then(() => dependencies.SendTabMessage(tab_id, message))
          .catch(() => null),
        timeout
      ]);
    } finally {
      clearTimeout(timeout_id);
    }
  }

  // Not awaited by callers: the panel line must never hold up the session.
  function SendStatus(
    status_session: ChapterPreloadSession,
    state: ChapterPreloadStatus['state'],
    end_reason: PreloadEndReason | null
  ): void {
    const status: ChapterPreloadStatus = {
      session_id: status_session.session_id,
      series_id: status_session.series_id,
      source_chapter_number: status_session.source_chapter_number,
      state,
      current_chapter_number:
        state === 'preparing' ? status_session.current_chapter_number : null,
      prepared_chapter_numbers: status_session.prepared_chapter_numbers,
      end_reason
    };

    void SendTabMessageWithTimeout(status_session.source_tab_id, {
      action: 'chapter-preload-status',
      status
    } as { action: string });
  }

  async function RemoveOwnWindow(window_id: number): Promise<void> {
    self_removed_window_ids.add(window_id);
    await dependencies.RemoveWindow(window_id).catch(() => undefined);
  }

  async function EndSession(
    reason: PreloadEndReason,
    end_detail: EndDetail = { source: 'event', refusal: null }
  ): Promise<void> {
    const ended_session = session;
    const ended_last_status = last_status;

    if (ended_session === null) return;

    session = null;
    last_status = null;
    StopTicker?.();
    StopTicker = null;

    if (
      ended_session.window_id !== null &&
      reason !== 'window-shown' &&
      reason !== 'window-closed'
    ) {
      await RemoveOwnWindow(ended_session.window_id);
    }

    await dependencies.WriteStoredSession(null);
    SendStatus(ended_session, 'finished', reason);

    // The user now reads in the shown window, so its tab auto-starts as a
    // normal tab again. Not awaited, like SendStatus.
    if (reason === 'window-shown' && ended_session.preload_tab_id !== null) {
      void SendTabMessageWithTimeout(ended_session.preload_tab_id, {
        action: 'release-preload-tab'
      });
    }

    // Says which rule ended the session and what the page last reported,
    // without URLs, so a short session can be diagnosed.
    console.info(LOG_TAG, {
      event: 'ended',
      session_id: ended_session.session_id,
      series_id: ended_session.series_id,
      reason,
      source: end_detail.source,
      refusal: end_detail.refusal,
      last_status: ended_last_status
    });
  }

  async function SendCommand(
    active_session: ChapterPreloadSession,
    action:
      | 'go-to-next-chapter'
      | 'start-preload-translation'
      | 'turn-preload-page'
      | 'turn-preload-page-back'
  ): Promise<unknown> {
    if (active_session.preload_tab_id === null) return null;

    return SendTabMessageWithTimeout(active_session.preload_tab_id, {
      action
    });
  }

  async function EndOnRefusedCommand(
    active_session: ChapterPreloadSession,
    response: unknown,
    reason: PreloadEndReason
  ): Promise<void> {
    if (IsAccepted(response) || !IsCurrent(active_session.session_id)) return;

    await EndSession(reason, {
      source: 'command',
      refusal: ReadRefusal(response)
    });
  }

  async function GoToNextChapter(
    active_session: ChapterPreloadSession
  ): Promise<void> {
    const reason = ResolveGoToNextEndReason(
      await SendCommand(active_session, 'go-to-next-chapter')
    );

    if (reason === null || !IsCurrent(active_session.session_id)) return;

    await EndSession(reason, { source: 'command', refusal: null });
  }

  // Chrome can leave a window created as minimized on screen. A failed check
  // or update is logged, not fatal: the preload tab still never auto-starts.
  async function EnsureMinimized(
    window_id: number
  ): Promise<'minimized' | 'reminimized' | 'unknown'> {
    try {
      if (await dependencies.IsWindowMinimized(window_id)) return 'minimized';

      await dependencies.MinimizeWindow(window_id);

      return 'reminimized';
    } catch {
      return 'unknown';
    }
  }

  // A reader that adds page images only near the viewport adds none while its
  // window is minimized, even when scrolled. The window is shown while
  // the tab scrolls through the chapter, then minimized again.
  async function RevealPages(
    active_session: ChapterPreloadSession
  ): Promise<void> {
    if (
      active_session.window_id === null ||
      active_session.preload_tab_id === null
    ) {
      return;
    }

    await dependencies.RestoreWindow(active_session.window_id);

    const response = await SendTabMessageWithTimeout(
      active_session.preload_tab_id,
      { action: 'reveal-preload-pages' },
      PAGE_REVEAL_TIMEOUT_MS
    );
    const window_state = await EnsureMinimized(active_session.window_id);
    const outcome = ReadRevealOutcome(response);

    console.info(LOG_TAG, {
      event: 'pages-revealed',
      session_id: active_session.session_id,
      outcome,
      window_state
    });

    // Only a scroll through the shown window lists every page, so only then
    // may the page count be recorded.
    if (outcome === 'revealed' && IsCurrent(active_session.session_id)) {
      await SaveSession({ ...active_session, has_complete_page_count: true });
    }
  }

  // A count lets a later session pass the chapter; a failed write only means
  // the chapter is revealed again then.
  async function RecordPageCount(
    active_session: ChapterPreloadSession,
    pick_lookup: NextPagePickLookup,
    is_paged_reader: boolean
  ): Promise<void> {
    if (
      !active_session.has_complete_page_count ||
      active_session.current_chapter_number === null
    ) {
      return;
    }

    const skip_reason = ReadUnturnedWriteSkipReason(
      pick_lookup,
      is_paged_reader
    );

    if (skip_reason !== null) {
      console.info(LOG_TAG, {
        event: 'page-count-write-skipped',
        session_id: active_session.session_id,
        source: 'send-start',
        reason: skip_reason
      });

      return;
    }

    try {
      await dependencies.WriteChapterPageCount(
        {
          series_id: active_session.series_id,
          chapter_number: active_session.current_chapter_number,
          page_hostname: active_session.source_hostname
        },
        active_session.stable_page_count
      );
    } catch (error) {
      console.warn(LOG_TAG, {
        event: 'page-count-write-failed',
        session_id: active_session.session_id,
        error
      });
    }
  }

  // A chapter whose pages are all translated is passed without a reveal; a
  // failed read counts as not prepared, so the chapter is revealed.
  async function IsCurrentChapterPrepared(
    active_session: ChapterPreloadSession,
    status: PageStatus | null,
    pick_lookup: NextPagePickLookup
  ): Promise<boolean> {
    if (
      active_session.step !== 'waiting-pages' ||
      active_session.has_revealed_pages ||
      active_session.current_chapter_number === null ||
      status === null ||
      status.page_count <= 0 ||
      !pick_lookup.is_read
    ) {
      return false;
    }

    try {
      const preparation = await dependencies.ReadChapterPreparation({
        series_id: active_session.series_id,
        chapter_number: active_session.current_chapter_number,
        page_hostname: active_session.source_hostname
      });

      return IsChapterPrepared({
        ...preparation,
        recorded_page_count: IsCountRecordedBeforePick(
          pick_lookup,
          preparation.recorded_at_ms
        )
          ? null
          : preparation.recorded_page_count,
        live_page_count: status.page_count
      });
    } catch (error) {
      console.warn(LOG_TAG, {
        event: 'preparation-read-failed',
        session_id: active_session.session_id,
        error
      });

      return false;
    }
  }

  async function LookUpNextPagePick(
    hostname: string
  ): Promise<NextPagePickLookup> {
    try {
      return {
        is_read: true,
        picked_at_ms: await dependencies.ReadNextPagePickedAt(hostname)
      };
    } catch (error) {
      console.warn(LOG_TAG, {
        event: 'next-page-pick-read-failed',
        session_id: session?.session_id ?? null,
        error
      });

      return { is_read: false };
    }
  }

  async function TurnPage(
    active_session: ChapterPreloadSession
  ): Promise<void> {
    const response = await SendCommand(active_session, 'turn-preload-page');
    const turn_outcome = ReadTurnOutcome(response);

    console.info(LOG_TAG, {
      event: 'page-turn-sent',
      session_id: active_session.session_id,
      page_turn_count: active_session.page_turn_count,
      outcome: turn_outcome,
      refusal: ReadTurnRefusal(response)
    });

    if (IsCurrent(active_session.session_id)) {
      await SaveSession({ ...active_session, turn_outcome });
    }
  }

  async function TurnPageBack(
    active_session: ChapterPreloadSession
  ): Promise<void> {
    const response = await SendCommand(
      active_session,
      'turn-preload-page-back'
    );

    if (IsAccepted(response) || !IsCurrent(active_session.session_id)) return;

    await SaveSession({ ...active_session, page_turn_count: 0 });
  }

  async function RecordFinishedChapterPageCount(
    decision: Extract<PreloadStepDecision, { kind: 'chapter-finished' }>
  ): Promise<void> {
    if (decision.page_count_to_record === null) return;

    try {
      await dependencies.WriteChapterPageCount(
        {
          series_id: decision.session.series_id,
          chapter_number: decision.session.previous_chapter_number,
          page_hostname: decision.session.source_hostname
        },
        decision.page_count_to_record
      );
    } catch (error) {
      console.warn(LOG_TAG, {
        event: 'page-count-write-failed',
        session_id: decision.session.session_id,
        error
      });
    }
  }

  // A settings read that fails counts as Off, so no window opens and no AI
  // call is made by mistake.
  async function ReadPreloadSettingsSafely(): Promise<PreloadSettings> {
    try {
      return await dependencies.ReadPreloadSettings();
    } catch (error) {
      console.warn(LOG_TAG, {
        event: 'settings-read-failed',
        session_id: session?.session_id ?? null,
        error
      });

      return OFF_PRELOAD_SETTINGS;
    }
  }

  // A request from the chapter that the session started from, or from one it
  // prepared, moves the running session forward in the same window.
  async function ApplyRebasedSession(
    previous_session: ChapterPreloadSession,
    rebased_session: ChapterPreloadSession
  ): Promise<void> {
    await SaveSession(rebased_session);

    // The panel line moves to the tab that asked.
    if (rebased_session.source_tab_id !== previous_session.source_tab_id) {
      SendStatus(previous_session, 'finished', null);
    }

    console.info(LOG_TAG, {
      event: 'rebased',
      session_id: rebased_session.session_id,
      series_id: rebased_session.series_id,
      chapter_number: rebased_session.source_chapter_number,
      prepared_count: rebased_session.prepared_chapter_numbers.length,
      target_chapter_count: rebased_session.target_chapter_count
    });

    if (
      rebased_session.prepared_chapter_numbers.length >=
      rebased_session.target_chapter_count
    ) {
      await EndSession('done');

      return;
    }

    SendStatus(rebased_session, 'preparing', null);
  }

  async function StartSession(request: PreloadRequest): Promise<boolean> {
    const source_url = ReadHttpUrl(request.source_url);
    const preload_settings = await ReadPreloadSettingsSafely();

    if (
      !preload_settings.is_enabled ||
      !Number.isInteger(preload_settings.chapter_count) ||
      preload_settings.chapter_count < 1 ||
      !IsFiniteChapterNumber(request.chapter_number) ||
      source_url === null ||
      !IsSiteEnabled(preload_settings.enabled_hostnames, source_url.hostname) ||
      (session !== null && session.window_id === request.source_window_id)
    ) {
      return false;
    }

    const running_session = session;
    const rebased_session =
      running_session !== null &&
      running_session.series_id === request.series_id
        ? RebasePreloadSession(
            running_session,
            {
              chapter_number: request.chapter_number,
              page_hostname: source_url.hostname,
              source_tab_id: request.source_tab_id
            },
            preload_settings.chapter_count
          )
        : null;

    if (running_session !== null && rebased_session !== null) {
      await ApplyRebasedSession(running_session, rebased_session);

      return true;
    }

    await EndSession('replaced');

    const now_ms = dependencies.NowMs();
    const opening_session: ChapterPreloadSession = {
      session_id: dependencies.CreateSessionId(),
      series_id: request.series_id,
      source_tab_id: request.source_tab_id,
      source_hostname: source_url.hostname,
      window_id: null,
      preload_tab_id: null,
      source_chapter_number: request.chapter_number,
      previous_chapter_number: request.chapter_number,
      current_chapter_number: null,
      departed_page_url: null,
      prepared_chapter_numbers: [],
      target_chapter_count: preload_settings.chapter_count,
      step: 'opening',
      step_started_at_ms: now_ms,
      stable_page_count: 0,
      stable_since_ms: now_ms,
      has_seen_run: false,
      has_revealed_pages: false,
      has_complete_page_count: false,
      page_turn_count: 0,
      run_page_count_before_turn: 0,
      turn_page_url: null,
      turn_outcome: 'pending'
    };

    await SaveSession(opening_session);

    let MarkWindowKnown: () => void = () => {};

    pending_window_creation = new Promise<void>(resolve => {
      MarkWindowKnown = resolve;
    });

    try {
      return await OpenWindow(opening_session, request.source_url);
    } finally {
      MarkWindowKnown();
    }
  }

  async function OpenWindow(
    opening_session: ChapterPreloadSession,
    source_url: string
  ): Promise<boolean> {
    let created_window: { window_id: number; tab_id: number };

    try {
      created_window = await dependencies.CreateWindow(source_url);
    } catch (error) {
      console.warn(LOG_TAG, {
        event: 'command-failed',
        session_id: opening_session.session_id,
        error
      });
      await EndSession('window-closed');

      return false;
    }

    if (!IsCurrent(opening_session.session_id)) {
      await RemoveOwnWindow(created_window.window_id);

      return true;
    }

    const opened_session: ChapterPreloadSession = {
      ...opening_session,
      window_id: created_window.window_id,
      preload_tab_id: created_window.tab_id,
      step: 'at-source',
      step_started_at_ms: dependencies.NowMs()
    };

    await SaveSession(opened_session);

    const window_state = await EnsureMinimized(created_window.window_id);

    StopTicker = dependencies.StartTicker(() => {
      void manager.Tick();
    });
    SendStatus(opened_session, 'preparing', null);
    console.info(LOG_TAG, {
      event: 'started',
      session_id: opened_session.session_id,
      series_id: opened_session.series_id,
      chapter_number: opened_session.source_chapter_number,
      window_state
    });

    return true;
  }

  async function RunTick(): Promise<void> {
    const current_session = session;

    if (
      current_session === null ||
      current_session.step === 'opening' ||
      current_session.preload_tab_id === null
    ) {
      return;
    }

    const preload_settings = await ReadPreloadSettingsSafely();

    if (!preload_settings.is_enabled) {
      await EndSession('extension-disabled');

      return;
    }

    if (
      !IsSiteEnabled(
        preload_settings.enabled_hostnames,
        current_session.source_hostname
      )
    ) {
      await EndSession('site-disabled');

      return;
    }

    if (preload_settings.chapter_count === 0) {
      await EndSession('preload-off');

      return;
    }

    const response = await SendTabMessageWithTimeout(
      current_session.preload_tab_id,
      { action: 'get-page-status' }
    );

    if (!IsCurrent(current_session.session_id)) return;

    const status = IsPreloadPageStatus(response) ? response : null;

    if (status !== null) {
      last_status = {
        // A `url:` chapter key holds the page path, so it is not logged.
        chapter_number: IsFiniteChapterNumber(status.chapter_number)
          ? status.chapter_number
          : null,
        page_count: status.page_count,
        queue_status: status.queue_status,
        is_preload_run: status.is_preload_run
      };
    }

    const pick_lookup = await LookUpNextPagePick(
      current_session.source_hostname
    );
    const is_current_chapter_prepared = await IsCurrentChapterPrepared(
      current_session,
      status,
      pick_lookup
    );
    const decision = ResolvePreloadStep(
      current_session,
      status,
      dependencies.NowMs(),
      is_current_chapter_prepared,
      HasNextPagePick(pick_lookup)
    );

    if (decision.session !== current_session) {
      await SaveSession(decision.session);
    }

    if (
      decision.session.current_chapter_number !== null &&
      decision.session.current_chapter_number !==
        current_session.current_chapter_number
    ) {
      SendStatus(decision.session, 'preparing', null);
    }

    switch (decision.kind) {
      case 'wait':
        return;
      case 'send-go-next':
        await GoToNextChapter(decision.session);

        return;
      case 'send-reveal':
        await RevealPages(decision.session);

        return;
      case 'send-start':
        await RecordPageCount(
          decision.session,
          pick_lookup,
          status?.is_paged_reader === true
        );
        await EndOnRefusedCommand(
          decision.session,
          await SendCommand(decision.session, 'start-preload-translation'),
          'start-refused'
        );

        return;
      case 'send-turn':
        await TurnPage(decision.session);

        return;
      case 'send-turn-back':
        await TurnPageBack(decision.session);

        return;
      case 'chapter-finished':
        await RecordFinishedChapterPageCount(decision);
        console.info(LOG_TAG, {
          event: decision.was_skipped ? 'chapter-skipped' : 'chapter-prepared',
          session_id: decision.session.session_id,
          series_id: decision.session.series_id,
          chapter_number: decision.session.previous_chapter_number,
          page_count_recorded: decision.page_count_to_record,
          finish_reason: decision.finish_reason
        });

        if (decision.is_last && !decision.is_turning_back) {
          await EndSession('done');

          return;
        }

        SendStatus(decision.session, 'preparing', null);

        if (!decision.is_next_chapter_open && !decision.is_turning_back) {
          await GoToNextChapter(decision.session);
        }

        return;
      case 'stop':
        await EndSession(decision.reason, { source: 'step', refusal: null });
    }
  }

  const manager: ChapterPreloadManager = {
    RequestPreload: request => RunSerially(() => StartSession(request), false),
    CancelPreload: (series_id, sender_window_id, opened_chapter) =>
      RunSerially(async () => {
        if (
          session === null ||
          session.series_id !== series_id ||
          (sender_window_id !== null && session.window_id === sender_window_id)
        ) {
          return false;
        }

        // A run on a chapter that the session started from or prepared never
        // meets the session's own run, so the session goes on.
        if (
          opened_chapter !== null &&
          IsChapterInPreloadSession(session, opened_chapter)
        ) {
          console.info(LOG_TAG, {
            event: 'cancel-skipped',
            session_id: session.session_id,
            series_id,
            chapter_number: opened_chapter.chapter_number
          });

          return false;
        }

        await EndSession('canceled');

        return true;
      }, false),
    RecordChapterPageCount: (chapter, page_count) =>
      RunSerially(async () => {
        const skip_reason = ReadUnturnedWriteSkipReason(
          await LookUpNextPagePick(chapter.page_hostname)
        );

        if (skip_reason !== null) {
          console.info(LOG_TAG, {
            event: 'page-count-write-skipped',
            source: 'own-tab',
            reason: skip_reason,
            series_id: chapter.series_id,
            chapter_number: chapter.chapter_number
          });

          return false;
        }

        await dependencies.WriteChapterPageCount(chapter, page_count);
        console.info(LOG_TAG, {
          event: 'reader-page-count-recorded',
          series_id: chapter.series_id,
          chapter_number: chapter.chapter_number,
          page_count
        });

        return true;
      }, false),
    Tick: () => {
      // A slow tick is never stacked behind another one.
      if (is_tick_pending) return Promise.resolve();

      is_tick_pending = true;

      return RunSerially(RunTick, undefined).finally(() => {
        is_tick_pending = false;
      });
    },
    HandleTabRemoved: tab_id =>
      RunSerially(async () => {
        if (session?.source_tab_id === tab_id) {
          await EndSession('source-tab-closed');
        }
      }, undefined),
    HandleWindowRemoved: window_id =>
      RunSerially(async () => {
        if (self_removed_window_ids.delete(window_id)) return;

        if (session?.window_id === window_id) {
          await EndSession('window-closed');
        }
      }, undefined),
    HandleWindowFocusChanged: window_id =>
      RunSerially(async () => {
        if (session === null || session.window_id !== window_id) return;

        // A brief focus at creation leaves the window minimized.
        const is_minimized = await dependencies
          .IsWindowMinimized(window_id)
          .catch(() => true);

        if (!is_minimized && session?.window_id === window_id) {
          await EndSession('window-shown');
        }
      }, undefined),
    CleanUpAfterRestart: () =>
      RunSerially(async () => {
        const stored_session = await dependencies.ReadStoredSession();

        if (stored_session === null) return;

        if (stored_session.window_id !== null) {
          await RemoveOwnWindow(stored_session.window_id);
        }

        await dependencies.WriteStoredSession(null);
        // Clears the "preparing" line in the reader's panel.
        SendStatus(stored_session, 'finished', null);
      }, undefined),
    IsPreloadTab: async (tab_id, window_id) => {
      await pending_window_creation;

      return (
        session !== null &&
        (session.preload_tab_id === tab_id || session.window_id === window_id)
      );
    },
    ReadSession: () => session
  };

  return manager;
}
