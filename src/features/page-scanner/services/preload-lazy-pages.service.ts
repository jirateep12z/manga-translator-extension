import { WaitAnimationFrames } from '@/lib/wait-animation-frames';
import {
  PRELOAD_FRAMES_PER_STOP,
  PRELOAD_GROWTH_WAIT_MS,
  PRELOAD_MAX_SCROLL_STOPS
} from '../constants/page-scanner';
import {
  IsScrollContainer,
  PlanPreloadScrollStops
} from '../lib/plan-preload-scroll';
import type { PageScanner } from './page-scanner.service';

export type ScrollTarget = {
  ReadScrollTopPx: () => number;
  ReadScrollHeightPx: () => number;
  ReadClientHeightPx: () => number;
  ScrollToPx: (scroll_top_px: number) => void;
};

export type WaitFrames = (frame_count: number) => Promise<void>;

export type WaitForGrowth = (
  previous_scroll_height_px: number
) => Promise<boolean>;

// Visits every part of the scroll range so the reader inserts the page images
// it only creates near the viewport, then returns to where the user was.
export async function ScrollThroughTarget(
  scroll_target: ScrollTarget,
  WaitFrames: WaitFrames,
  ShouldContinue: () => boolean,
  WaitForGrowth: WaitForGrowth
): Promise<boolean> {
  const starting_scroll_top_px = scroll_target.ReadScrollTopPx();
  let visited_stop_count = 0;
  let last_stop_px = 0;

  try {
    for (;;) {
      const scroll_height_px = scroll_target.ReadScrollHeightPx();
      const stops = PlanPreloadScrollStops(
        {
          scroll_height_px,
          client_height_px: scroll_target.ReadClientHeightPx()
        },
        last_stop_px,
        PRELOAD_MAX_SCROLL_STOPS - visited_stop_count
      );

      if (stops.length === 0) return true;

      for (const scroll_top_px of stops) {
        if (!ShouldContinue()) return false;

        scroll_target.ScrollToPx(scroll_top_px);
        await WaitFrames(PRELOAD_FRAMES_PER_STOP);
        visited_stop_count++;
        last_stop_px = scroll_top_px;
      }

      const has_reached_stop_cap =
        visited_stop_count >= PRELOAD_MAX_SCROLL_STOPS;

      if (has_reached_stop_cap || !ShouldContinue()) return false;

      const has_grown = await WaitForGrowth(scroll_height_px);

      if (!has_grown) return true;
    }
  } finally {
    scroll_target.ScrollToPx(starting_scroll_top_px);
  }
}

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

// Makes lazily inserted page images exist before a chapter run, then rescans
// so the run starts with them. Animation frames do not run in a hidden tab,
// so the preload is skipped there.
export async function PreloadLazyPages(
  scanner: PageScanner,
  ShouldContinue: () => boolean,
  document_ref: Document = document
): Promise<boolean> {
  if (document_ref.visibilityState !== 'visible') return false;

  const first_page = scanner.GetPages()[0];
  const page_element = first_page
    ? scanner.GetElement(first_page.page_id)
    : null;

  if (!page_element) return false;

  const scroll_element = FindScrollElement(page_element, document_ref);
  const view = document_ref.defaultView;

  if (!scroll_element || !view) return false;

  const has_reached_end = await ScrollThroughTarget(
    CreateElementScrollTarget(scroll_element),
    WaitAnimationFrames,
    ShouldContinue,
    previous_scroll_height_px =>
      WaitForScrollGrowth(scroll_element, previous_scroll_height_px, view)
  );

  scanner.Rescan();

  return has_reached_end;
}
