import { useEffect, useState } from 'react';
import { HIGHLIGHT_OUTSET_PX } from '../constants/next-chapter-control';

type HighlightBox = {
  top: number;
  left: number;
  width: number;
  height: number;
};

function IsSameBox(left: HighlightBox | null, right: HighlightBox): boolean {
  return (
    left !== null &&
    left.top === right.top &&
    left.left === right.left &&
    left.width === right.width &&
    left.height === right.height
  );
}

function ToViewportBox(rect: DOMRect): HighlightBox {
  const { clientWidth, clientHeight } = document.documentElement;
  const top = Math.max(0, rect.top - HIGHLIGHT_OUTSET_PX);
  const left = Math.max(0, rect.left - HIGHLIGHT_OUTSET_PX);
  const right = Math.min(clientWidth, rect.right + HIGHLIGHT_OUTSET_PX);
  const bottom = Math.min(clientHeight, rect.bottom + HIGHLIGHT_OUTSET_PX);

  return {
    top,
    left,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top)
  };
}

export function ControlHighlight({ element }: { element: HTMLElement | null }) {
  const [box, set_box] = useState<HighlightBox | null>(null);

  useEffect(() => {
    if (element === null) return;

    let frame_id = 0;

    const Track = () => {
      const next_box = ToViewportBox(element.getBoundingClientRect());

      set_box(previous_box =>
        IsSameBox(previous_box, next_box) ? previous_box : next_box
      );
      frame_id = requestAnimationFrame(Track);
    };

    Track();

    return () => cancelAnimationFrame(frame_id);
  }, [element]);

  if (element === null || box === null) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed z-50 border-2 border-black"
      style={{
        top: box.top,
        left: box.left,
        width: box.width,
        height: box.height
      }}
    >
      <div className="size-full border-2 border-white" />
    </div>
  );
}
