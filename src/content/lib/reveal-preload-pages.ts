import type { PreloadRevealOutcome } from '@/features/chapter-preload';
import type { SurveyResult } from '@/features/page-scanner';

export type VisibilityTarget = {
  readonly visibilityState: DocumentVisibilityState;
  addEventListener: (type: 'visibilitychange', listener: () => void) => void;
  removeEventListener: (type: 'visibilitychange', listener: () => void) => void;
};

function WaitForVisible(
  document_ref: VisibilityTarget,
  timeout_ms: number
): Promise<boolean> {
  if (document_ref.visibilityState === 'visible') return Promise.resolve(true);

  return new Promise(resolve => {
    const timeout_id = setTimeout(() => {
      document_ref.removeEventListener('visibilitychange', HandleChange);
      resolve(false);
    }, timeout_ms);

    function HandleChange(): void {
      if (document_ref.visibilityState !== 'visible') return;

      clearTimeout(timeout_id);
      document_ref.removeEventListener('visibilitychange', HandleChange);
      resolve(true);
    }

    document_ref.addEventListener('visibilitychange', HandleChange);
  });
}

/**
 * Scrolls through a preload tab's chapter once the background has shown its
 * window, so a reader that adds page images only near the viewport adds
 * them all. The page learns that it is shown from a visibility change; a page
 * still hidden after visible_timeout_ms runs no animation frames, so it is not
 * scrolled.
 */
export async function RevealPreloadPages(input: {
  document_ref: VisibilityTarget;
  visible_timeout_ms: number;
  ScrollThroughPages: () => Promise<SurveyResult>;
}): Promise<PreloadRevealOutcome> {
  const is_visible = await WaitForVisible(
    input.document_ref,
    input.visible_timeout_ms
  );

  const { is_complete } = await input.ScrollThroughPages();

  if (!is_visible) return 'not-visible';

  return is_complete ? 'revealed' : 'partial';
}
