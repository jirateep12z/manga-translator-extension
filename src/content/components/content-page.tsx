import {
  FormatPreloadStatus,
  IsFiniteChapterNumber,
  PAGE_STABLE_MS,
  ResolvePreloadStartRefusal,
  type CancelChapterPreloadMessage,
  type ChapterPreloadStatus,
  type GetPreloadTabRoleMessage,
  type GoToNextOutcome,
  type PreloadCommandTarget,
  type RecordChapterPageCountMessage,
  type RequestChapterPreloadMessage,
  type TurnPageOutcome
} from '@/features/chapter-preload';
import {
  FormatChapterLabel,
  ResolvePanelVisibility,
  type OpenOptionsPageMessage,
  type SeriesState,
  type TabCommandTarget
} from '@/features/chapter-translation';
import {
  FloatingPanel,
  SeriesConfirmationCard,
  UseChapterTranslation,
  UseSeriesState
} from '@/features/chapter-translation/ui';
import {
  FindPickedControl,
  PICKING_HINT_TEXT_BY_KIND,
  RequestControlPick,
  type ControlKind,
  type ControlPick,
  type FoundControl
} from '@/features/next-chapter-control';
import {
  ControlHighlight,
  ControlPicker,
  ReaderControlRow,
  UseNextChapterOffer,
  UseReaderControl
} from '@/features/next-chapter-control/ui';
import { OverlayLayer, type OverlayPage } from '@/features/overlay';
import {
  PreloadLazyPages,
  type PageScanner,
  type SurveyResult
} from '@/features/page-scanner';
import { UseScannedPages } from '@/features/page-scanner/ui';
import {
  DetectPageChapterNumber,
  ExtractLiveChapterNumbers,
  ExtractPageInfo
} from '@/features/series-detection';
import { DEFAULT_SETTINGS, type PublicSettings } from '@/features/settings';
import { UseTheme } from '@/features/theme/ui';
import { IsRecord } from '@/lib/is-record';
import { SendRuntimeMessage } from '@/lib/messaging';
import type { TargetLanguage } from '@/types/target-language';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  NEXT_CONTROL_WAIT_MS,
  PAGE_TURN_RESCAN_DELAY_MS,
  PRELOAD_REVEAL_SCROLL_BUDGET_MS,
  PRELOAD_REVEAL_VISIBLE_TIMEOUT_MS
} from '../constants/content';
import { DispatchArrowKey, ReadForwardKey } from '../lib/arrow-key';
import {
  CreateChapterTracker,
  TrackTitleChange,
  TrackUrlChange
} from '../lib/chapter-tracker';
import type { ShadowHost } from '../lib/create-shadow-host';
import { IsPageTurnWithinChapter } from '../lib/is-page-turn-within-chapter';
import { CreateKeyPageTurner } from '../lib/key-page-turner';
import { ListPageMarks } from '../lib/list-page-marks';
import {
  MergePendingStart,
  ResolvePreloadFollowUp,
  type PreloadStartRequest
} from '../lib/preload-start-request';
import { ResolveAutoStartMode } from '../lib/resolve-auto-start-mode';
import { ResolvePageTurn } from '../lib/resolve-page-turn';
import { RevealPreloadPages } from '../lib/reveal-preload-pages';
import { ShouldCancelChapterPreload } from '../lib/should-cancel-chapter-preload';
import { ShouldRecordChapterPageCount } from '../lib/should-record-chapter-page-count';
import {
  CanRequestChapterPreload,
  ShouldRequestChapterPreload
} from '../lib/should-request-chapter-preload';
import { ToChapterKey } from '../lib/to-chapter-key';
import { WaitForPickedControl } from '../lib/wait-for-picked-control';
import { WaitForStablePageCount } from '../lib/wait-for-stable-page-count';
import { WatchLongStrip } from '../lib/watch-long-strip';
import { WatchTabShown } from '../lib/watch-tab-shown';
import { ObserveDocumentChanges } from '../services/observe-document-changes.service';
import { WatchPageChanges } from '../services/watch-page-changes.service';

type ConfirmationMode = 'confirm' | 'choose';

type ContentPageProps = {
  public_settings: PublicSettings | null;
  scanner: PageScanner;
  shadow_host: ShadowHost;
  RegisterTabCommandTarget: (target: TabCommandTarget | null) => void;
  RegisterPreloadCommandTarget: (target: PreloadCommandTarget | null) => void;
  UpdateTargetLanguage: (target_language: TargetLanguage) => void;
};

function ResolveHeaderText(
  series_state: SeriesState | null,
  detected_chapter_number: string | null
): string {
  if (series_state?.status === 'bound') {
    return `${series_state.canonical_title} · ${FormatChapterLabel(series_state.chapter_number, detected_chapter_number)}`;
  }

  if (series_state?.status === 'unlinked') {
    return series_state.detected_title === ''
      ? 'Not linked'
      : `Not linked — detected: ${series_state.detected_title}`;
  }

  return 'Manga Translator';
}

function OpenOptionsPage(): void {
  const message: OpenOptionsPageMessage = { action: 'open-options-page' };

  SendRuntimeMessage(message).catch((error: unknown) => {
    console.warn('[content] open-options-page', { outcome: 'failed', error });
  });
}

// A failed question counts as a normal tab, so auto-start still works when
// the background cannot answer.
async function ReadIsPreloadTab(): Promise<boolean> {
  try {
    const response = await SendRuntimeMessage<unknown>({
      action: 'get-preload-tab-role'
    } satisfies GetPreloadTabRoleMessage);

    return IsRecord(response) && response.is_preload_tab === true;
  } catch (error) {
    console.warn('[content] get-preload-tab-role', {
      outcome: 'failed',
      error
    });

    return false;
  }
}

// A failed send never affects the run.
function SendChapterPreloadMessage(
  message:
    | RequestChapterPreloadMessage
    | CancelChapterPreloadMessage
    | RecordChapterPageCountMessage
): void {
  SendRuntimeMessage(message).catch((error: unknown) => {
    console.warn('[content] chapter-preload', {
      action: message.action,
      outcome: 'failed',
      error
    });
  });
}

export function ContentPage({
  public_settings,
  scanner,
  shadow_host,
  RegisterTabCommandTarget,
  RegisterPreloadCommandTarget,
  UpdateTargetLanguage
}: ContentPageProps) {
  const pages = UseScannedPages(scanner);
  const [page_info, set_page_info] = useState(() =>
    ExtractPageInfo(document, location)
  );
  const {
    series_state,
    series_page_url,
    all_series,
    is_submitting,
    is_auto_translate_saving,
    confirm_error_message,
    DetectSeries,
    LoadAllSeries,
    ConfirmExistingSeries,
    CreateNewSeries,
    SetAutoTranslate,
    EnableAutoTranslateIfUnset
  } = UseSeriesState({ page_info, has_candidates: pages.length > 0 });
  const target_language =
    public_settings?.target_language ?? DEFAULT_SETTINGS.target_language;
  const [is_expanded, set_is_expanded] = useState(false);
  const [preload_status, set_preload_status] =
    useState<ChapterPreloadStatus | null>(null);
  // A status from a session that this chapter did not start is not shown.
  const chapter_preload_status =
    preload_status !== null &&
    series_state?.status === 'bound' &&
    preload_status.series_id === series_state.series_id &&
    preload_status.source_chapter_number === series_state.chapter_number
      ? preload_status
      : null;
  const preload_end_reason =
    chapter_preload_status?.state === 'finished'
      ? chapter_preload_status.end_reason
      : null;
  const {
    pick: next_page_pick,
    is_loaded: is_next_page_pick_loaded,
    problem_text: next_page_problem_text,
    test_target: next_page_test_target,
    SavePickedElement: SaveNextPagePickedElement,
    RemovePick: RemoveNextPagePick,
    TestPick: TestNextPagePick
  } = UseReaderControl({
    control_kind: 'next-page',
    own_host: shadow_host.host_element,
    chapter_url: page_info.url,
    is_expanded,
    end_reason: preload_end_reason
  });
  const [has_survey_gaps, set_has_survey_gaps] = useState(false);
  const [is_paged_reader, set_is_paged_reader] = useState(false);
  const takes_late_pages =
    next_page_pick !== null || has_survey_gaps || is_paged_reader;
  const {
    queue_state,
    page_results,
    cached_page_count,
    has_cached_translations,
    Start,
    Pause,
    Resume,
    Stop,
    RetryPage,
    Reset
  } = UseChapterTranslation({
    scanner,
    pages,
    series_state,
    target_language,
    page_hostname: location.hostname,
    page_url: location.href,
    takes_late_pages,
    SetHostHidden: shadow_host.SetHidden
  });
  const [wrapper_element, set_wrapper_element] =
    useState<HTMLDivElement | null>(null);
  const [is_showing_original, set_is_showing_original] = useState(false);
  const [original_region_keys, set_original_region_keys] = useState<
    ReadonlySet<string>
  >(() => new Set());
  const [confirmation_mode, set_confirmation_mode] =
    useState<ConfirmationMode | null>(null);
  const pending_start_ref = useRef<boolean | null>(null);
  const series_state_ref = useRef(series_state);
  const page_info_ref = useRef(page_info);
  const chapter_tracker_ref = useRef(
    CreateChapterTracker(page_info.chapter_number)
  );
  // page_info.url drops the query, so the full chapter URL is kept here.
  const chapter_url_ref = useRef(location.href);
  const chapter_key_ref = useRef(
    ToChapterKey(location.href, page_info.chapter_number)
  );
  const scrolled_chapter_key_ref = useRef<string | null>(null);
  const page_count_record_controller_ref = useRef<AbortController | null>(null);
  const is_preloading_ref = useRef(false);
  // The chapter URL that already started a run, automatic or manual, so an
  // automatic run starts at most once per chapter.
  const auto_started_url_ref = useRef<string | null>(null);
  // A start requested while a preload runs; it follows that preload.
  const pending_start_request_ref = useRef<PreloadStartRequest | null>(null);
  // The chapter URL where the switch turned auto-translate on. That chapter
  // is not translated by the change.
  const auto_translate_enabled_url_ref = useRef<string | null>(null);
  const [is_tab_visible, set_is_tab_visible] = useState(
    () => document.visibilityState === 'visible'
  );
  // Whether the background drives this tab as a preload tab, per page URL.
  const [preload_tab_role, set_preload_tab_role] = useState<{
    page_url: string;
    is_preload_tab: boolean;
  } | null>(null);
  const [picking_kind, set_picking_kind] = useState<ControlKind | null>(null);
  const [focus_pending_kind, set_focus_pending_kind] =
    useState<ControlKind | null>(null);
  const picking_chapter_key_ref = useRef<string | null>(null);
  const next_page_pick_ref = useRef(next_page_pick);
  const previous_queue_ref = useRef({
    status: queue_state.status,
    is_cache_only: queue_state.is_cache_only
  });
  const {
    pick: next_chapter_pick,
    is_loaded: is_next_chapter_pick_loaded,
    problem_text: next_chapter_problem_text,
    test_target,
    ReloadPick,
    SavePickedElement,
    ReportMissingControl,
    RemovePick,
    TestPick
  } = UseReaderControl({
    control_kind: 'next-chapter',
    own_host: shadow_host.host_element,
    chapter_url: page_info.url,
    is_expanded,
    end_reason: preload_end_reason
  });
  const is_run_active =
    queue_state.status === 'translating' || queue_state.status === 'paused';
  const {
    offer: next_chapter_offer,
    highlight_target,
    RefreshOffer,
    SetHighlighted
  } = UseNextChapterOffer({
    is_searching:
      series_state?.status === 'bound' &&
      is_next_chapter_pick_loaded &&
      next_chapter_pick === null &&
      is_expanded &&
      !is_run_active &&
      picking_kind === null,
    chapter_key: ToChapterKey(page_info.url, page_info.chapter_number),
    own_host: shadow_host.host_element
  });

  UseTheme(public_settings?.theme ?? 'system', wrapper_element);

  useEffect(() => {
    const HandleVisibilityChange = () =>
      set_is_tab_visible(document.visibilityState === 'visible');

    document.addEventListener('visibilitychange', HandleVisibilityChange);

    return () =>
      document.removeEventListener('visibilitychange', HandleVisibilityChange);
  }, []);

  useEffect(() => {
    const role_page_url = page_info.url;
    let is_current = true;

    void ReadIsPreloadTab().then(is_preload_tab => {
      if (is_current) {
        set_preload_tab_role({ page_url: role_page_url, is_preload_tab });
      }
    });

    return () => {
      is_current = false;
    };
  }, [page_info.url]);

  useEffect(() => {
    series_state_ref.current = series_state;
  }, [series_state]);

  useEffect(() => {
    next_page_pick_ref.current = next_page_pick;
  }, [next_page_pick]);

  useEffect(
    () =>
      WatchPageChanges(({ url: next_url, is_title_only }) => {
        const tracker = chapter_tracker_ref.current;
        const { chapter_number: detected_number, is_from_title } =
          DetectPageChapterNumber(document, location);

        if (
          !is_title_only &&
          IsPageTurnWithinChapter({
            previous_url: chapter_url_ref.current,
            next_url,
            previous_chapter_number:
              tracker.chapter_number ?? tracker.shown_number,
            next_chapter_number: detected_number
          })
        ) {
          if (next_page_pick_ref.current !== null) scanner.Rescan();

          return;
        }

        const change = is_title_only
          ? TrackTitleChange(
              tracker,
              ExtractLiveChapterNumbers(document, location)
            )
          : TrackUrlChange(tracker, {
              previous_url: chapter_url_ref.current,
              next_url,
              detected_number,
              is_from_title
            });

        chapter_tracker_ref.current = change.tracker;

        if (!change.is_chapter_changed) return;

        const next_page_info = {
          ...ExtractPageInfo(document, location),
          chapter_number: change.tracker.chapter_number
        };

        chapter_url_ref.current = next_url;
        chapter_key_ref.current = ToChapterKey(
          next_url,
          next_page_info.chapter_number
        );
        page_count_record_controller_ref.current?.abort();
        page_count_record_controller_ref.current = null;
        Reset();
        set_has_survey_gaps(false);
        set_is_paged_reader(false);
        set_preload_status(null);
        auto_started_url_ref.current = null;
        auto_translate_enabled_url_ref.current = null;
        pending_start_ref.current = null;
        set_original_region_keys(new Set());
        set_is_showing_original(false);
        set_confirmation_mode(null);
        set_picking_kind(null);
        set_focus_pending_kind(null);
        page_info_ref.current = next_page_info;
        set_page_info(next_page_info);

        if (change.scanner_action === 'reset') scanner.Reset();
        else if (change.scanner_action === 'restart') scanner.Restart();
        else scanner.Rescan();
      }),
    [Reset, scanner]
  );

  const OpenConfirmation = useCallback(
    (mode: ConfirmationMode) => {
      set_confirmation_mode(mode);
      set_is_expanded(true);
      void LoadAllSeries();
    },
    [LoadAllSeries, set_is_expanded]
  );

  useEffect(() => {
    if (!is_paged_reader) return;

    return WatchLongStrip(scanner, () => {
      set_is_paged_reader(false);
      set_has_survey_gaps(true);
    });
  }, [is_paged_reader, scanner]);

  // Readers that insert page images only near the viewport are scrolled
  // through first, so the run covers pages the user has not scrolled to.
  const StartAfterPreload = useCallback(
    async (
      is_retranslation: boolean,
      bound_state: SeriesState,
      is_cache_only = false
    ): Promise<void> => {
      let request: PreloadStartRequest = {
        is_retranslation,
        bound_state,
        is_cache_only,
        chapter_key: chapter_key_ref.current
      };

      // A preload is already scrolling. The request follows it instead of
      // being dropped, so neither a manual start nor the next chapter's
      // automatic start is lost.
      if (is_preloading_ref.current) {
        pending_start_request_ref.current = MergePendingStart(
          pending_start_request_ref.current,
          request
        );

        return;
      }

      is_preloading_ref.current = true;

      try {
        for (;;) {
          let survey: SurveyResult = {
            is_complete: false,
            has_uncovered_stops: false,
            is_paged_reader: false
          };

          const scroll_chapter_key = chapter_key_ref.current;

          try {
            survey = await PreloadLazyPages(
              scanner,
              () => chapter_key_ref.current === scroll_chapter_key
            );
          } catch (error) {
            console.warn('[content] preload-lazy-pages', {
              outcome: 'failed',
              error
            });
          }

          const follow_up = ResolvePreloadFollowUp({
            own_request: request,
            pending: pending_start_request_ref.current,
            current_chapter_key: chapter_key_ref.current
          });

          pending_start_request_ref.current = null;

          if (follow_up.kind === 'preload') {
            request = follow_up.request;
            continue;
          }

          if (follow_up.kind === 'start') {
            set_has_survey_gaps(
              !survey.is_complete || survey.has_uncovered_stops
            );

            if (survey.is_paged_reader) set_is_paged_reader(true);

            scrolled_chapter_key_ref.current = survey.is_complete
              ? follow_up.request.chapter_key
              : null;
            Start(
              follow_up.request.is_retranslation,
              follow_up.request.bound_state,
              follow_up.request.is_cache_only
            );
          }

          return;
        }
      } finally {
        is_preloading_ref.current = false;
      }
    },
    [scanner, Start]
  );

  // A manual start marks the chapter as started before saving the setting,
  // so the saved setting cannot trigger an automatic start.
  const StartManually = useCallback(
    (is_retranslation: boolean, bound_state: SeriesState): void => {
      auto_started_url_ref.current = chapter_url_ref.current;
      void StartAfterPreload(is_retranslation, bound_state);

      if (
        bound_state.status === 'bound' &&
        !bound_state.is_auto_translate_enabled
      ) {
        void EnableAutoTranslateIfUnset(bound_state.series_id);
      }
    },
    [StartAfterPreload, EnableAutoTranslateIfUnset]
  );

  const HandleStart = useCallback(
    async (is_retranslation: boolean): Promise<void> => {
      let current_state = series_state_ref.current;

      if (
        current_state === null ||
        (current_state.status === 'unlinked' &&
          current_state.is_detection_failed)
      ) {
        current_state = await DetectSeries();
      }

      if (current_state === null) return;

      if (current_state.status === 'bound') {
        StartManually(is_retranslation, current_state);

        return;
      }

      pending_start_ref.current = is_retranslation;
      OpenConfirmation('confirm');
    },
    [DetectSeries, OpenConfirmation, StartManually]
  );

  const HandleConfirmed = useCallback(
    (bound_state: SeriesState | null) => {
      if (bound_state === null) return;

      const pending_start = pending_start_ref.current;

      pending_start_ref.current = null;
      set_confirmation_mode(null);

      if (pending_start !== null) {
        StartManually(pending_start, bound_state);
      }
    },
    [StartManually]
  );

  const is_extension_enabled = public_settings?.is_enabled === true;
  const is_provider_configured =
    public_settings?.is_provider_configured === true;
  const page_count = pages.length;
  const queue_status = queue_state.status;
  const is_preload_tab =
    preload_tab_role?.page_url === page_info.url
      ? preload_tab_role.is_preload_tab
      : null;

  useEffect(() => {
    if (page_info_ref.current !== page_info) return;

    const auto_start_mode = ResolveAutoStartMode({
      is_extension_enabled,
      is_provider_configured,
      series_state,
      series_page_url,
      current_page_url: page_info.url,
      cached_page_count,
      page_count,
      queue_status,
      is_tab_visible,
      has_auto_started:
        auto_started_url_ref.current === chapter_url_ref.current,
      has_enabled_auto_translate_here:
        auto_translate_enabled_url_ref.current === chapter_url_ref.current,
      is_preload_tab
    });

    if (auto_start_mode === null || series_state?.status !== 'bound') return;

    auto_started_url_ref.current = chapter_url_ref.current;
    console.info('[content] auto-start', {
      mode: auto_start_mode,
      series_id: series_state.series_id,
      chapter_number: series_state.chapter_number
    });
    void StartAfterPreload(
      false,
      series_state,
      auto_start_mode === 'cache-only'
    );
  }, [
    is_extension_enabled,
    is_provider_configured,
    series_state,
    series_page_url,
    page_info,
    cached_page_count,
    page_count,
    queue_status,
    is_tab_visible,
    is_preload_tab,
    StartAfterPreload
  ]);

  const RequestChapterPreloadIfPicked = useCallback(
    async (series_id: string, chapter_number: string): Promise<void> => {
      const requested_chapter_key = chapter_key_ref.current;
      const pick = await ReloadPick();
      const blocked_outcome =
        pick === null
          ? 'not-picked'
          : chapter_key_ref.current !== requested_chapter_key
            ? 'chapter-changed'
            : null;

      if (blocked_outcome !== null) {
        console.info('[content] chapter-preload', {
          action: 'request-chapter-preload',
          outcome: blocked_outcome
        });

        return;
      }

      SendChapterPreloadMessage({
        action: 'request-chapter-preload',
        series_id,
        chapter_number
      });
    },
    [ReloadPick]
  );

  const RecordChapterPageCountWhenStable = useCallback(
    async (record: {
      series_id: string;
      chapter_number: string;
      chapter_key: string;
      run_page_count: number;
    }): Promise<void> => {
      page_count_record_controller_ref.current?.abort();

      const controller = new AbortController();

      page_count_record_controller_ref.current = controller;

      const stable_page_count = await WaitForStablePageCount({
        scanner,
        stable_ms: PAGE_STABLE_MS,
        signal: controller.signal
      });

      if (page_count_record_controller_ref.current === controller) {
        page_count_record_controller_ref.current = null;
      }

      if (
        stable_page_count === null ||
        chapter_key_ref.current !== record.chapter_key
      ) {
        return;
      }

      SendChapterPreloadMessage({
        action: 'record-chapter-page-count',
        series_id: record.series_id,
        chapter_number: record.chapter_number,
        page_count: Math.max(stable_page_count, record.run_page_count)
      });
    },
    [scanner]
  );

  useEffect(() => () => page_count_record_controller_ref.current?.abort(), []);

  useEffect(() => {
    const previous_queue = previous_queue_ref.current;
    const current_queue = {
      status: queue_state.status,
      is_cache_only: queue_state.is_cache_only,
      is_preload: queue_state.is_preload,
      series_id: queue_state.series_id,
      chapter_number: queue_state.chapter_number,
      completed_count: queue_state.completed_count
    };

    previous_queue_ref.current = {
      status: current_queue.status,
      is_cache_only: current_queue.is_cache_only
    };

    const canceled_series_id = ShouldCancelChapterPreload(
      previous_queue,
      current_queue,
      takes_late_pages
    );

    if (canceled_series_id !== null) {
      SendChapterPreloadMessage({
        action: 'cancel-chapter-preload',
        series_id: canceled_series_id,
        ...(current_queue.chapter_number === null
          ? {}
          : { chapter_number: current_queue.chapter_number })
      });
    }

    const scanned_page_count = scanner.GetPages().length;

    if (
      ShouldRecordChapterPageCount({
        previous_status: previous_queue.status,
        queue_state: current_queue,
        series_state,
        has_scrolled_through:
          scrolled_chapter_key_ref.current === chapter_key_ref.current,
        is_paged_reader,
        page_count: scanned_page_count
      }) &&
      current_queue.series_id !== null &&
      current_queue.chapter_number !== null
    ) {
      void RecordChapterPageCountWhenStable({
        series_id: current_queue.series_id,
        chapter_number: current_queue.chapter_number,
        chapter_key: chapter_key_ref.current,
        run_page_count: queue_state.jobs.length
      });
    }

    if (
      ShouldRequestChapterPreload({
        previous_status: previous_queue.status,
        queue_state: current_queue,
        series_state,
        completed_count: current_queue.completed_count,
        takes_late_pages
      }) &&
      current_queue.series_id !== null &&
      current_queue.chapter_number !== null
    ) {
      void RequestChapterPreloadIfPicked(
        current_queue.series_id,
        current_queue.chapter_number
      );
    }
  }, [
    queue_state.status,
    queue_state.is_cache_only,
    queue_state.is_preload,
    queue_state.series_id,
    queue_state.chapter_number,
    queue_state.completed_count,
    queue_state.jobs.length,
    series_state,
    is_paged_reader,
    takes_late_pages,
    scanner,
    RecordChapterPageCountWhenStable,
    RequestChapterPreloadIfPicked
  ]);

  // Turning the switch on only saves the setting; the current chapter is not
  // translated because of it. Turning it off also stops the series' preload
  // session.
  const HandleAutoTranslateChange = useCallback(
    (is_auto_translate_enabled: boolean) => {
      if (series_state?.status !== 'bound') return;

      if (is_auto_translate_enabled) {
        auto_translate_enabled_url_ref.current = chapter_url_ref.current;
      } else {
        SendChapterPreloadMessage({
          action: 'cancel-chapter-preload',
          series_id: series_state.series_id
        });
      }

      void SetAutoTranslate(series_state.series_id, is_auto_translate_enabled);
    },
    [series_state, SetAutoTranslate]
  );

  const HandleCancelConfirmation = useCallback(() => {
    pending_start_ref.current = null;
    set_confirmation_mode(null);
  }, []);

  const HandleToggleRegion = useCallback((region_key: string) => {
    set_original_region_keys(previous_keys => {
      const next_keys = new Set(previous_keys);

      if (!next_keys.delete(region_key)) next_keys.add(region_key);

      return next_keys;
    });
  }, []);

  // `pages` changes when the reader recreates page elements, so overlays move
  // to the new elements instead of staying on detached ones.
  const overlay_pages = useMemo(() => {
    const scanned_page_ids = new Set(pages.map(page => page.page_id));

    return queue_state.jobs.flatMap((job): OverlayPage[] => {
      const element = scanned_page_ids.has(job.page_id)
        ? scanner.GetElement(job.page_id)
        : null;

      if (!element) return [];

      return [
        {
          page_id: job.page_id,
          page_index: job.page_index,
          element,
          job_status: job.status,
          result: page_results.get(job.page_id) ?? null
        }
      ];
    });
  }, [queue_state.jobs, page_results, scanner, pages]);

  const latest_ref = useRef({
    pages,
    series_state,
    series_page_url,
    page_url: page_info.url,
    has_cached_translations,
    is_extension_enabled,
    is_provider_configured,
    queue_status: queue_state.status,
    is_cache_only: queue_state.is_cache_only,
    is_preload: queue_state.is_preload,
    queue_series_id: queue_state.series_id,
    queue_chapter_number: queue_state.chapter_number,
    run_page_count: queue_state.jobs.length,
    is_paged_reader,
    HandleStart,
    OpenConfirmation,
    Start
  });

  useEffect(() => {
    latest_ref.current = {
      pages,
      series_state,
      series_page_url,
      page_url: page_info.url,
      has_cached_translations,
      is_extension_enabled,
      is_provider_configured,
      queue_status: queue_state.status,
      is_cache_only: queue_state.is_cache_only,
      is_preload: queue_state.is_preload,
      queue_series_id: queue_state.series_id,
      queue_chapter_number: queue_state.chapter_number,
      run_page_count: queue_state.jobs.length,
      is_paged_reader,
      HandleStart,
      OpenConfirmation,
      Start
    };
  });

  if (picking_kind !== null && is_run_active) set_picking_kind(null);

  const HandleStartPicking = useCallback(
    (control_kind: ControlKind) => {
      if (is_run_active) return;

      picking_chapter_key_ref.current = chapter_key_ref.current;
      set_picking_kind(control_kind);
    },
    [is_run_active]
  );

  const FinishPicking = useCallback(() => {
    set_focus_pending_kind(picking_kind);
    set_picking_kind(null);
  }, [picking_kind]);

  const HandleRowFocusTaken = useCallback(
    () => set_focus_pending_kind(null),
    []
  );

  const RequestPreloadAfterPick = useCallback((): void => {
    const latest = latest_ref.current;
    const { queue_series_id, queue_chapter_number } = latest;

    if (
      queue_series_id === null ||
      queue_chapter_number === null ||
      !CanRequestChapterPreload({
        queue_state: {
          status: latest.queue_status,
          is_cache_only: latest.is_cache_only,
          is_preload: latest.is_preload,
          series_id: queue_series_id,
          chapter_number: queue_chapter_number
        },
        series_state: latest.series_state
      })
    ) {
      return;
    }

    SendChapterPreloadMessage({
      action: 'request-chapter-preload',
      series_id: queue_series_id,
      chapter_number: queue_chapter_number
    });
  }, []);

  const HandleUseOffer = useCallback(async (): Promise<void> => {
    const used_chapter_key = chapter_key_ref.current;
    const shown_offer = next_chapter_offer;

    SetHighlighted(false);

    const current_offer = RefreshOffer();

    if (current_offer === null) {
      ReportMissingControl();
      set_focus_pending_kind('next-chapter');

      return;
    }

    if (
      current_offer.selector !== shown_offer?.selector ||
      current_offer.label !== shown_offer.label
    ) {
      return;
    }

    const is_saved = await SavePickedElement(current_offer.element);

    if (used_chapter_key !== chapter_key_ref.current) return;

    set_focus_pending_kind('next-chapter');

    if (is_saved) RequestPreloadAfterPick();
  }, [
    next_chapter_offer,
    SetHighlighted,
    RefreshOffer,
    ReportMissingControl,
    SavePickedElement,
    RequestPreloadAfterPick
  ]);

  const HandlePicked = useCallback(
    async (element: HTMLElement): Promise<void> => {
      const picked_kind = picking_kind;
      const picked_chapter_key = picking_chapter_key_ref.current;

      if (picked_kind === null) return;

      FinishPicking();

      const SavePicked =
        picked_kind === 'next-chapter'
          ? SavePickedElement
          : SaveNextPagePickedElement;
      const is_saved = await SavePicked(element);

      if (picked_chapter_key !== chapter_key_ref.current) return;

      set_focus_pending_kind(picked_kind);

      if (is_saved && picked_kind === 'next-chapter') RequestPreloadAfterPick();
    },
    [
      picking_kind,
      SavePickedElement,
      SaveNextPagePickedElement,
      FinishPicking,
      RequestPreloadAfterPick
    ]
  );

  useEffect(() => {
    let turn_rescan_timer_id: ReturnType<typeof setTimeout> | null = null;
    const control_wait_controller = new AbortController();
    const IsCommandReady = (): boolean => {
      const { series_state: current_state } = latest_ref.current;

      return (
        current_state?.status === 'bound' &&
        IsFiniteChapterNumber(current_state.chapter_number)
      );
    };
    const FindControl = (pick: ControlPick): FoundControl =>
      FindPickedControl({
        root: document,
        own_host: shadow_host.host_element,
        pick
      });
    const ListAttachedPages = (): {
      page_id: string;
      element: HTMLImageElement;
    }[] => {
      scanner.Rescan();

      return scanner.GetPages().flatMap(({ page_id }) => {
        const element = scanner.GetElement(page_id);

        return element ? [{ page_id, element }] : [];
      });
    };
    const key_page_turner = CreateKeyPageTurner({
      ReadForwardKey: () =>
        ReadForwardKey(ListAttachedPages()[0]?.element ?? null),
      PressKey: arrow_key => DispatchArrowKey(document.body, arrow_key),
      ReadPageMarks: () =>
        ListPageMarks(
          ListAttachedPages().map(({ page_id, element }) => ({
            page_id,
            box: element.getBoundingClientRect()
          })),
          { width_px: innerWidth, height_px: innerHeight }
        )
    });
    const ScheduleTurnRescan = (): void => {
      if (turn_rescan_timer_id !== null) clearTimeout(turn_rescan_timer_id);

      turn_rescan_timer_id = setTimeout(() => {
        turn_rescan_timer_id = null;
        scanner.Rescan();
      }, PAGE_TURN_RESCAN_DELAY_MS);
    };
    const GoToNextChapter = async (): Promise<GoToNextOutcome> => {
      const Finish = (
        outcome: GoToNextOutcome,
        match_count = 0
      ): GoToNextOutcome => {
        console.info('[content] go-to-next-chapter', { outcome, match_count });

        return outcome;
      };

      if (!IsCommandReady()) return Finish('not-ready');

      const pick = await RequestControlPick('next-chapter');

      if (pick === null) return Finish('not-picked');

      const shown_controller = new AbortController();
      const StopWatching = WatchTabShown(document, () =>
        shown_controller.abort()
      );
      const { element, match_count } = await WaitForPickedControl({
        FindControl: () => FindControl(pick),
        ObserveChanges: ObserveDocumentChanges,
        timeout_ms: NEXT_CONTROL_WAIT_MS,
        signal: AbortSignal.any([
          control_wait_controller.signal,
          shown_controller.signal
        ])
      });

      StopWatching();

      if (shown_controller.signal.aborted) {
        return Finish('tab-shown', match_count);
      }

      if (element === null || control_wait_controller.signal.aborted) {
        return Finish('not-found', match_count);
      }

      element.click();

      return Finish('clicked', match_count);
    };
    const TurnPreloadPage = async (): Promise<TurnPageOutcome> => {
      const Finish = (
        outcome: TurnPageOutcome,
        method: 'button' | 'arrow-key' | null = null,
        match_count = 0
      ): TurnPageOutcome => {
        console.info('[content] turn-preload-page', {
          outcome,
          method,
          match_count
        });

        return outcome;
      };

      if (!IsCommandReady()) return Finish('not-ready');

      const pick = await RequestControlPick('next-page');
      const found_control = pick === null ? null : FindControl(pick);
      const match_count = found_control?.match_count ?? 0;
      const plan = ResolvePageTurn({
        found_control,
        is_paged_reader: latest_ref.current.is_paged_reader
      });

      if (plan.kind === 'refuse') {
        return Finish(plan.outcome, null, match_count);
      }

      if (plan.kind === 'click') plan.element.click();
      else key_page_turner.TurnForward(chapter_key_ref.current);

      ScheduleTurnRescan();

      return Finish(
        'clicked',
        plan.kind === 'click' ? 'button' : 'arrow-key',
        match_count
      );
    };
    const target: PreloadCommandTarget = {
      GoToNextChapter,
      TurnPreloadPage,
      TurnPreloadPageBack: () =>
        key_page_turner.TurnBack(chapter_key_ref.current),
      StartPreloadTranslation: () => {
        const latest = latest_ref.current;
        const bound_state =
          latest.series_state?.status === 'bound' ? latest.series_state : null;
        const refusal = ResolvePreloadStartRefusal({
          is_extension_enabled: latest.is_extension_enabled,
          is_provider_configured: latest.is_provider_configured,
          is_series_bound: bound_state !== null,
          is_auto_translate_enabled:
            bound_state?.is_auto_translate_enabled === true,
          series_page_url: latest.series_page_url,
          page_url: latest.page_url,
          page_count: latest.pages.length,
          queue_status: latest.queue_status
        });

        if (refusal !== null || bound_state === null) {
          console.info('[content] start-preload-translation', {
            outcome: 'refused',
            refusal
          });

          return refusal ?? 'series-not-bound';
        }

        // No lazy-page scroll and no auto-start record: the tab is hidden.
        set_has_survey_gaps(false);
        latest.Start(false, bound_state, false, true);

        return null;
      },
      ShowPreloadStatus: set_preload_status,
      ReleasePreloadTab: () =>
        set_preload_tab_role({
          page_url: latest_ref.current.page_url,
          is_preload_tab: false
        }),
      RevealPages: () =>
        RevealPreloadPages({
          document_ref: document,
          visible_timeout_ms: PRELOAD_REVEAL_VISIBLE_TIMEOUT_MS,
          ScrollThroughPages: async () => {
            const scroll_chapter_key = chapter_key_ref.current;
            const scroll_deadline_ms =
              performance.now() + PRELOAD_REVEAL_SCROLL_BUDGET_MS;
            const survey = await PreloadLazyPages(
              scanner,
              () =>
                chapter_key_ref.current === scroll_chapter_key &&
                performance.now() < scroll_deadline_ms
            );

            if (
              survey.is_paged_reader &&
              chapter_key_ref.current === scroll_chapter_key
            ) {
              set_is_paged_reader(true);
            }

            return survey;
          }
        })
    };

    RegisterPreloadCommandTarget(target);

    return () => {
      if (turn_rescan_timer_id !== null) clearTimeout(turn_rescan_timer_id);

      control_wait_controller.abort();
      RegisterPreloadCommandTarget(null);
    };
  }, [RegisterPreloadCommandTarget, shadow_host, scanner]);

  useEffect(() => {
    RegisterTabCommandTarget({
      ReadPageStatus: () => {
        const latest = latest_ref.current;
        const bound_state =
          latest.series_state?.status === 'bound' ? latest.series_state : null;

        return {
          is_available: true,
          series: bound_state
            ? {
                series_id: bound_state.series_id,
                canonical_title: bound_state.canonical_title
              }
            : null,
          chapter_number: latest.series_state?.chapter_number ?? null,
          page_count: latest.pages.length,
          has_cached_translations: latest.has_cached_translations,
          page_url: latest.page_url,
          series_page_url: latest.series_page_url,
          queue_status: latest.queue_status,
          is_preload_run: latest.is_preload,
          run_page_count: latest.run_page_count,
          is_paged_reader: latest.is_paged_reader
        };
      },
      StartChapterTranslation: is_retranslation => {
        const latest = latest_ref.current;

        const is_full_run_active =
          (latest.queue_status === 'translating' ||
            latest.queue_status === 'paused') &&
          !latest.is_cache_only;

        // A full run may replace a cache-only run.
        if (latest.pages.length === 0 || is_full_run_active) {
          return false;
        }

        set_is_expanded(true);
        void latest.HandleStart(is_retranslation);

        return true;
      },
      OpenSeriesPicker: () => {
        const latest = latest_ref.current;

        if (latest.pages.length === 0) return false;

        latest.OpenConfirmation('choose');

        return true;
      }
    });

    return () => RegisterTabCommandTarget(null);
  }, [RegisterTabCommandTarget]);

  // An open confirmation or an active run keeps the panel visible, so a
  // popup command on a page with few images still shows its result.
  const is_panel_visible =
    ResolvePanelVisibility({
      is_enabled: public_settings?.is_enabled === true,
      page_count: pages.length,
      is_series_bound: series_state?.status === 'bound',
      has_chapter_number: page_info.chapter_number !== null
    }) ||
    confirmation_mode !== null ||
    queue_state.status !== 'idle';
  const preload_status_text =
    chapter_preload_status === null
      ? null
      : FormatPreloadStatus(chapter_preload_status);
  const is_overlay_visible =
    page_results.size > 0 ||
    queue_state.jobs.some(
      job => job.status === 'in_flight' || job.status === 'failed'
    );
  const confirmation =
    confirmation_mode === null ? null : (
      <SeriesConfirmationCard
        mode={confirmation_mode}
        detected_title={
          series_state?.detected_title ?? page_info.title_candidates[0] ?? ''
        }
        chapter_number={
          series_state?.chapter_number ?? page_info.chapter_number ?? ''
        }
        candidates={
          series_state?.status === 'unlinked' ? series_state.candidates : []
        }
        all_series={all_series}
        is_submitting={is_submitting}
        error_message={confirm_error_message}
        OnCancel={HandleCancelConfirmation}
        OnConfirmExisting={(series_id, chapter_number) =>
          void ConfirmExistingSeries(series_id, chapter_number).then(
            HandleConfirmed
          )
        }
        OnCreateNew={(new_title, chapter_number) =>
          void CreateNewSeries(new_title, chapter_number).then(HandleConfirmed)
        }
      />
    );
  const preload_chapter_count =
    public_settings?.next_chapter_preload_count ??
    DEFAULT_SETTINGS.next_chapter_preload_count;
  const reader_controls =
    series_state?.status === 'bound' ? (
      <div className="flex flex-col gap-3">
        <ReaderControlRow
          control_kind="next-chapter"
          is_focus_pending={focus_pending_kind === 'next-chapter'}
          is_loaded={is_next_chapter_pick_loaded}
          is_run_active={is_run_active}
          pick={next_chapter_pick}
          problem_text={next_chapter_problem_text}
          offer={
            next_chapter_offer === null
              ? null
              : {
                  label: next_chapter_offer.label,
                  preload_chapter_count
                }
          }
          is_arrow_key_used={false}
          OnFocusTaken={HandleRowFocusTaken}
          OnPick={() => HandleStartPicking('next-chapter')}
          OnRemove={() => void RemovePick()}
          OnTest={TestPick}
          OnUse={() => void HandleUseOffer()}
          OnUseHighlightChange={SetHighlighted}
        />
        <ReaderControlRow
          control_kind="next-page"
          is_focus_pending={focus_pending_kind === 'next-page'}
          is_loaded={is_next_page_pick_loaded}
          is_run_active={is_run_active}
          pick={next_page_pick}
          problem_text={next_page_problem_text}
          offer={null}
          is_arrow_key_used={is_paged_reader}
          OnFocusTaken={HandleRowFocusTaken}
          OnPick={() => HandleStartPicking('next-page')}
          OnRemove={() => void RemoveNextPagePick()}
          OnTest={TestNextPagePick}
          OnUse={() => undefined}
          OnUseHighlightChange={() => undefined}
        />
      </div>
    ) : null;

  return (
    <div ref={set_wrapper_element} className="text-foreground font-sans">
      {is_overlay_visible ? (
        <OverlayLayer
          pages={overlay_pages}
          target_language={target_language}
          is_showing_original={is_showing_original}
          original_region_keys={original_region_keys}
          OnRetryPage={page_index => void RetryPage(page_index)}
          OnToggleRegion={HandleToggleRegion}
        />
      ) : null}
      {is_panel_visible && picking_kind === null ? (
        <FloatingPanel
          is_expanded={is_expanded}
          header_text={ResolveHeaderText(
            series_state,
            page_info.chapter_number
          )}
          queue_state={queue_state}
          target_language={target_language}
          has_cached_translations={has_cached_translations}
          is_showing_original={is_showing_original}
          reader_controls={reader_controls}
          preload_status_text={preload_status_text}
          is_provider_configured={
            public_settings?.is_provider_configured === true
          }
          auto_translate={
            series_state?.status === 'bound'
              ? {
                  is_enabled: series_state.is_auto_translate_enabled,
                  is_saving: is_auto_translate_saving
                }
              : null
          }
          confirmation={confirmation}
          OnAutoTranslateChange={HandleAutoTranslateChange}
          OnExpandedChange={set_is_expanded}
          OnOpenSettings={OpenOptionsPage}
          OnPause={Pause}
          OnResume={Resume}
          OnShowOriginalChange={set_is_showing_original}
          OnStart={is_retranslation => void HandleStart(is_retranslation)}
          OnStop={Stop}
          OnTargetLanguageChange={UpdateTargetLanguage}
        />
      ) : null}
      {picking_kind !== null ? (
        <ControlPicker
          hint_text={PICKING_HINT_TEXT_BY_KIND[picking_kind]}
          own_host={shadow_host.host_element}
          OnCancel={FinishPicking}
          OnPick={element => void HandlePicked(element)}
        />
      ) : null}
      <ControlHighlight
        element={test_target ?? next_page_test_target ?? highlight_target}
      />
    </div>
  );
}
