import { IsFullyInViewport, type ViewportRect } from './capture-geometry';

const SCROLL_SETTLE_FRAME_COUNT = 2;

export type ScrollablePage = {
  scrollIntoView: (options: ScrollIntoViewOptions) => void;
  getBoundingClientRect: () => ViewportRect;
};

export async function ScrollPageIntoView(input: {
  element: ScrollablePage;
  ReadViewportSize: () => { width_px: number; height_px: number };
  WaitFrames: (frame_count: number) => Promise<void>;
}): Promise<boolean> {
  input.element.scrollIntoView({ block: 'center', behavior: 'instant' });
  await input.WaitFrames(SCROLL_SETTLE_FRAME_COUNT);

  return IsFullyInViewport(
    input.element.getBoundingClientRect(),
    input.ReadViewportSize()
  );
}
