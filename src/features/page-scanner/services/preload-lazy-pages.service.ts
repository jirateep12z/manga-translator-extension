import { WaitAnimationFrames } from '@/lib/wait-animation-frames';
import { PRELOAD_GROWTH_WAIT_MS } from '../constants/page-scanner';
import { IsPagedReader } from '../lib/is-paged-reader';
import { IsScrollContainer } from '../lib/scroll-container';
import type { SurveyResult } from '../types/page-scanner';
import type { PageScanner } from './page-scanner.service';
import { SurveyPages, type ScrollTarget } from './survey-pages.service';

const SKIPPED_SURVEY: SurveyResult = {
  is_complete: false,
  has_uncovered_stops: false,
  is_paged_reader: false
};

function WaitForScrollGrowth(
  scroll_element: Element,
  previous_scroll_height_px: number,
  view: Window
): Promise<boolean> {
  return new Promise(resolve => {
    let frame_id = 0;
    const timer_id = view.setTimeout(() => {
      view.cancelAnimationFrame(frame_id);
      resolve(false);
    }, PRELOAD_GROWTH_WAIT_MS);

    const CheckGrowth = () => {
      if (scroll_element.scrollHeight > previous_scroll_height_px) {
        view.clearTimeout(timer_id);
        resolve(true);

        return;
      }

      frame_id = view.requestAnimationFrame(CheckGrowth);
    };

    CheckGrowth();
  });
}

// Readers such as long-strip viewers scroll an inner element instead of the
// window, so the nearest scrolling ancestor of a page is used.
function FindScrollElement(
  page_element: Element,
  document_ref: Document
): Element | null {
  const view = document_ref.defaultView;

  for (
    let element = page_element.parentElement;
    element !== null && element !== document_ref.body;
    element = element.parentElement
  ) {
    const overflow_y = view?.getComputedStyle(element).overflowY ?? '';

    if (
      IsScrollContainer({
        overflow_y,
        scroll_height_px: element.scrollHeight,
        client_height_px: element.clientHeight
      })
    ) {
      return element;
    }
  }

  return document_ref.scrollingElement;
}

function CreateElementScrollTarget(element: Element): ScrollTarget {
  return {
    ReadScrollTopPx: () => element.scrollTop,
    ReadScrollHeightPx: () => element.scrollHeight,
    ReadClientHeightPx: () => element.clientHeight,
    // An explicit instant scroll overrides `scroll-behavior: smooth`, which
    // would otherwise skip the stops in between.
    ScrollToPx: scroll_top_px =>
      element.scrollTo({ top: scroll_top_px, behavior: 'instant' })
  };
}

function FindAttachedElement(scanner: PageScanner): HTMLImageElement | null {
  for (const { page_id } of scanner.GetPages()) {
    const element = scanner.GetElement(page_id);

    if (element) return element;
  }

  return null;
}

function SkipSurvey(scanner: PageScanner): SurveyResult {
  return {
    ...SKIPPED_SURVEY,
    is_paged_reader: IsPagedReader({
      page_spans: scanner.ReadSurveyLayout(0).page_spans,
      is_survey_complete: false,
      has_same_pages: false
    })
  };
}

export async function PreloadLazyPages(
  scanner: PageScanner,
  ShouldContinue: () => boolean,
  document_ref: Document = document
): Promise<SurveyResult> {
  await scanner.WaitUntilReady();

  if (document_ref.visibilityState !== 'visible') return SkipSurvey(scanner);

  const page_element = FindAttachedElement(scanner);

  if (!page_element) return SKIPPED_SURVEY;

  const view = document_ref.defaultView;
  const scroll_element = FindScrollElement(page_element, document_ref);

  if (!scroll_element || !view) return SkipSurvey(scanner);

  const is_window_scroll = scroll_element === document_ref.scrollingElement;
  const { is_complete, has_uncovered_stops, has_same_pages, ...measurements } =
    await SurveyPages({
      scroll_target: CreateElementScrollTarget(scroll_element),
      ReadLayout: () =>
        scanner.ReadSurveyLayout(
          is_window_scroll ? 0 : scroll_element.getBoundingClientRect().top
        ),
      ReadNowMs: () => performance.now(),
      ShouldContinue,
      WaitForGrowth: previous_scroll_height_px =>
        WaitForScrollGrowth(scroll_element, previous_scroll_height_px, view),
      WaitFrames: WaitAnimationFrames
    });
  const is_paged_reader = IsPagedReader({
    page_spans: scanner.ReadSurveyLayout(0).page_spans,
    is_survey_complete: is_complete,
    has_same_pages
  });

  console.info('[content] survey-pages', {
    outcome: is_complete ? 'complete' : 'partial',
    is_paged_reader,
    ...measurements
  });

  return { is_complete, has_uncovered_stops, is_paged_reader };
}
