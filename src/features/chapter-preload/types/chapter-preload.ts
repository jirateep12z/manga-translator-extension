export type ChapterArrival = 'arrived' | 'pending' | 'wrong-chapter';

export type PreloadEndReason =
  | 'done'
  | 'timeout'
  | 'wrong-chapter'
  | 'no-pages'
  | 'start-refused'
  | 'run-ended'
  | 'canceled'
  | 'replaced'
  | 'source-tab-closed'
  | 'window-closed'
  | 'window-shown'
  | 'extension-disabled'
  | 'site-disabled'
  | 'preload-off'
  | 'next-control-missing'
  | 'next-control-not-found'
  | 'next-command-failed'
  | 'next-chapter-not-opened'
  | 'left-chapter';

export type ChapterPreloadStep =
  | 'opening'
  | 'at-source'
  | 'moving'
  | 'waiting-pages'
  | 'translating'
  | 'turning-pages'
  | 'turning-back';

export type TurnOutcome = 'pending' | 'clicked' | 'not-found' | 'not-turned';

export type ChapterFinishReason =
  | 'no-new-page'
  | 'not-turned'
  | 'next-page-missing'
  | 'next-chapter-opened'
  | 'turn-limit';

export type ChapterPreloadSession = {
  session_id: string;
  series_id: string;
  source_tab_id: number;
  source_hostname: string;
  window_id: number | null;
  preload_tab_id: number | null;
  source_chapter_number: string;
  previous_chapter_number: string;
  current_chapter_number: string | null;
  departed_page_url: string | null;
  prepared_chapter_numbers: string[];
  // The setting's chapter count when the session started or was last rebased.
  target_chapter_count: number;
  step: ChapterPreloadStep;
  step_started_at_ms: number;
  stable_page_count: number;
  stable_since_ms: number;
  has_seen_run: boolean;
  // Whether the tab scrolled through the current chapter in the shown window,
  // so a reader that adds page images only near the viewport added them all.
  has_revealed_pages: boolean;
  // Whether the last reveal scrolled through the current chapter in the shown
  // window, so its page count holds every page and may be recorded.
  has_complete_page_count: boolean;
  page_turn_count: number;
  run_page_count_before_turn: number;
  turn_page_url: string | null;
  turn_outcome: TurnOutcome;
};

export type OpenedChapter = { chapter_number: string; page_hostname: string };

export type PreloadStepDecision =
  | {
      kind:
        | 'wait'
        | 'send-go-next'
        | 'send-reveal'
        | 'send-start'
        | 'send-turn'
        | 'send-turn-back';
      session: ChapterPreloadSession;
    }
  | {
      kind: 'chapter-finished';
      session: ChapterPreloadSession;
      is_last: boolean;
      was_skipped: boolean;
      page_count_to_record: number | null;
      is_next_chapter_open: boolean;
      is_turning_back: boolean;
      finish_reason: ChapterFinishReason | null;
    }
  | {
      kind: 'stop';
      reason: PreloadEndReason;
      session: ChapterPreloadSession;
    };

export type ChapterPreloadStatus = {
  session_id: string;
  series_id: string;
  source_chapter_number: string;
  state: 'preparing' | 'finished';
  current_chapter_number: string | null;
  prepared_chapter_numbers: string[];
  end_reason: PreloadEndReason | null;
};

export type GoToNextRefusal = 'not-picked' | 'not-found' | 'not-ready';

export type GoToNextOutcome = 'clicked' | 'tab-shown' | GoToNextRefusal;

export type GoToNextChapterResponse = {
  accepted: boolean;
  reason?: GoToNextRefusal;
};

export type TurnPreloadPageMessage = { action: 'turn-preload-page' };

export type TurnPageRefusal = 'not-picked' | 'not-found' | 'not-ready';

export type TurnPageOutcome = 'clicked' | TurnPageRefusal;

export type TurnPreloadPageResponse = {
  accepted: boolean;
  reason?: TurnPageRefusal;
};

export type TurnPreloadPageBackMessage = { action: 'turn-preload-page-back' };

export type TurnPreloadPageBackResponse = {
  accepted: boolean;
  reason?: 'at-start';
};

export type PreloadStartRefusal =
  | 'extension-disabled'
  | 'provider-not-configured'
  | 'series-not-bound'
  | 'auto-translate-off'
  | 'stale-series-state'
  | 'no-pages'
  | 'queue-not-idle';

export type PreloadRevealOutcome = 'revealed' | 'partial' | 'not-visible';

export type PreloadCommandTarget = {
  GoToNextChapter: () => Promise<GoToNextOutcome>;
  TurnPreloadPage: () => Promise<TurnPageOutcome>;
  TurnPreloadPageBack: () => boolean;
  // null when the preload run started.
  StartPreloadTranslation: () => PreloadStartRefusal | null;
  ShowPreloadStatus: (status: ChapterPreloadStatus) => void;
  // The session ended because the user showed the window; the tab is a
  // normal tab from now on.
  ReleasePreloadTab: () => void;
  // Scrolls through the chapter in the shown window, so the reader adds every
  // page image, then rescans.
  RevealPages: () => Promise<PreloadRevealOutcome>;
};

export type RevealPreloadPagesMessage = { action: 'reveal-preload-pages' };

export type PreloadRevealResponse = {
  accepted: boolean;
  outcome?: PreloadRevealOutcome;
};

export type PreloadStartResponse = {
  accepted: boolean;
  reason?: PreloadStartRefusal;
};

export type RequestChapterPreloadMessage = {
  action: 'request-chapter-preload';
  series_id: string;
  chapter_number: string;
};

export type CancelChapterPreloadMessage = {
  action: 'cancel-chapter-preload';
  series_id: string;
  // The chapter of the run that starts; an older content script sends none.
  chapter_number?: string;
};

export type RecordChapterPageCountMessage = {
  action: 'record-chapter-page-count';
  series_id: string;
  chapter_number: string;
  page_count: number;
};

export type ChapterPreloadResponse = { accepted: boolean };

// A content script asks whether its tab belongs to the preload window, so
// that auto-start never runs there.
export type GetPreloadTabRoleMessage = { action: 'get-preload-tab-role' };

export type PreloadTabRoleResponse = { is_preload_tab: boolean };

export type GoToNextChapterMessage = { action: 'go-to-next-chapter' };

export type StartPreloadTranslationMessage = {
  action: 'start-preload-translation';
};

export type ChapterPreloadStatusMessage = {
  action: 'chapter-preload-status';
  status: ChapterPreloadStatus;
};
