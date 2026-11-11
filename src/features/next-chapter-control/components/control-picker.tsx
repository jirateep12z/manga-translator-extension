import { Button } from '@/components/ui/button';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  NEW_TAB_REFUSED_TEXT,
  PICKER_POINTER_EVENT_TYPES,
  TAP_MAX_MOVE_PX,
  WHEEL_LINE_HEIGHT_PX
} from '../constants/next-chapter-control';
import { ReadNormalizedLabel } from '../lib/control-label';
import { IsNewTabLink } from '../lib/is-new-tab-link';
import { ListKeyboardCandidates } from '../lib/list-keyboard-candidates';
import { ResolvePickTarget } from '../lib/resolve-pick-target';
import { ControlHighlight } from './control-highlight';

type PagePoint = { x: number; y: number };

function ReadPageElementAt(
  own_host: Element,
  point: PagePoint
): Element | null {
  return (
    document
      .elementsFromPoint(point.x, point.y)
      .find(element => element !== own_host && !own_host.contains(element)) ??
    null
  );
}

function ReadEventPoint(event: Event): PagePoint | null {
  if (event instanceof MouseEvent) {
    return { x: event.clientX, y: event.clientY };
  }

  if (typeof TouchEvent !== 'undefined' && event instanceof TouchEvent) {
    const touch = event.changedTouches.item(0);

    return touch === null ? null : { x: touch.clientX, y: touch.clientY };
  }

  return null;
}

function ReadActiveTouchCount(event: Event): number | null {
  return typeof TouchEvent !== 'undefined' && event instanceof TouchEvent
    ? event.touches.length
    : null;
}

function IsTapDistance(
  start_point: PagePoint | null,
  end_point: PagePoint | null
): boolean {
  return (
    start_point !== null &&
    end_point !== null &&
    Math.hypot(end_point.x - start_point.x, end_point.y - start_point.y) <=
      TAP_MAX_MOVE_PX
  );
}

function IsPointInside(element: Element | null, point: PagePoint): boolean {
  if (element === null) return false;

  const rect = element.getBoundingClientRect();

  return (
    point.x >= rect.left &&
    point.x <= rect.right &&
    point.y >= rect.top &&
    point.y <= rect.bottom
  );
}

function IsScrollableY(node: Element): boolean {
  const { overflowY } = getComputedStyle(node);

  return (
    (overflowY === 'auto' || overflowY === 'scroll') &&
    node.scrollHeight > node.clientHeight
  );
}

function IsBodyOwnScroller(): boolean {
  const root_overflow_y = getComputedStyle(document.documentElement).overflowY;

  return root_overflow_y !== 'visible' && IsScrollableY(document.body);
}

function FindScrollContainer(start: Element | null): Element | null {
  for (
    let node = start;
    node !== null &&
    node !== document.body &&
    node !== document.documentElement;
    node = node.parentElement
  ) {
    if (IsScrollableY(node)) return node;
  }

  return IsBodyOwnScroller() ? document.body : null;
}

function ReadWheelScale(event: WheelEvent): number {
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) {
    return WHEEL_LINE_HEIGHT_PX;
  }

  return event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? innerHeight : 1;
}

function FormatKeyboardTargetText(label: string): string {
  return `Selected: ${label === '' ? 'a button with no text' : `"${label}"`} · Enter to pick, Esc to cancel`;
}

function ResolveNextKeyboardIndex(
  current_index: number,
  candidate_count: number,
  is_backward: boolean
): number {
  if (current_index < 0) return is_backward ? candidate_count - 1 : 0;

  const step = is_backward ? -1 : 1;

  return (current_index + step + candidate_count) % candidate_count;
}

export function ControlPicker({
  hint_text,
  own_host,
  OnCancel,
  OnPick
}: {
  hint_text: string;
  own_host: Element;
  OnCancel: () => void;
  OnPick: (element: HTMLElement) => void;
}) {
  const [target, set_target] = useState<HTMLElement | null>(null);
  const [message, set_message] = useState<string | null>(null);
  const overlay_ref = useRef<HTMLDivElement>(null);
  const bar_ref = useRef<HTMLDivElement>(null);
  const cancel_ref = useRef<HTMLButtonElement>(null);
  const target_ref = useRef<HTMLElement | null>(null);
  const keyboard_index_ref = useRef(-1);
  const touch_start_point_ref = useRef<PagePoint | null>(null);
  const callbacks_ref = useRef({ OnCancel, OnPick });

  useEffect(() => {
    callbacks_ref.current = { OnCancel, OnPick };
  });

  const SetTarget = useCallback((next_target: HTMLElement | null) => {
    if (next_target !== target_ref.current) set_message(null);

    target_ref.current = next_target;
    set_target(next_target);
  }, []);

  const ResolveTargetAt = useCallback(
    (point: PagePoint): HTMLElement | null => {
      const element = ReadPageElementAt(own_host, point);

      return element === null ? null : ResolvePickTarget(element);
    },
    [own_host]
  );

  const TryPick = useCallback((element: HTMLElement) => {
    if (IsNewTabLink(element)) {
      set_message(NEW_TAB_REFUSED_TEXT);

      return;
    }

    callbacks_ref.current.OnPick(element);
  }, []);

  useEffect(() => {
    bar_ref.current?.focus();
  }, []);

  useEffect(() => {
    const HandlePointerEvent = (event: Event) => {
      if (event.target !== own_host) return;

      const point = ReadEventPoint(event);

      if (point !== null && IsPointInside(cancel_ref.current, point)) return;

      event.preventDefault();
      event.stopImmediatePropagation();

      if (event.type === 'touchstart') {
        touch_start_point_ref.current =
          ReadActiveTouchCount(event) === 1 ? point : null;

        return;
      }

      const is_primary_click =
        event.type === 'click' &&
        event instanceof MouseEvent &&
        event.button === 0;
      const is_tap =
        event.type === 'touchend' &&
        ReadActiveTouchCount(event) === 0 &&
        IsTapDistance(touch_start_point_ref.current, point);

      if (event.type === 'touchend') touch_start_point_ref.current = null;
      if (point === null || (!is_primary_click && !is_tap)) return;

      const picked_element = ResolveTargetAt(point);

      if (picked_element !== null) TryPick(picked_element);
    };

    const HandleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== 'Tab' &&
        event.key !== 'Enter' &&
        event.key !== 'Escape'
      ) {
        return;
      }

      event.preventDefault();
      event.stopImmediatePropagation();

      if (event.key === 'Escape') {
        callbacks_ref.current.OnCancel();

        return;
      }

      if (event.key === 'Enter') {
        if (target_ref.current !== null) TryPick(target_ref.current);

        return;
      }

      const candidates = ListKeyboardCandidates(document, own_host);

      if (candidates.length === 0) return;

      const next_index = ResolveNextKeyboardIndex(
        keyboard_index_ref.current,
        candidates.length,
        event.shiftKey
      );
      const candidate = candidates[next_index];

      keyboard_index_ref.current = next_index;
      candidate.scrollIntoView({ block: 'center' });
      SetTarget(candidate);
      set_message(FormatKeyboardTargetText(ReadNormalizedLabel(candidate)));
    };

    for (const event_type of PICKER_POINTER_EVENT_TYPES) {
      window.addEventListener(event_type, HandlePointerEvent, {
        capture: true,
        passive: false
      });
    }

    window.addEventListener('keydown', HandleKeyDown, { capture: true });

    return () => {
      for (const event_type of PICKER_POINTER_EVENT_TYPES) {
        window.removeEventListener(event_type, HandlePointerEvent, {
          capture: true
        });
      }

      window.removeEventListener('keydown', HandleKeyDown, { capture: true });
    };
  }, [own_host, ResolveTargetAt, TryPick, SetTarget]);

  useEffect(() => {
    const overlay = overlay_ref.current;

    if (overlay === null) return;

    const HandleWheel = (event: WheelEvent) => {
      event.preventDefault();

      const scale = ReadWheelScale(event);
      const scroll_container = FindScrollContainer(
        ReadPageElementAt(own_host, { x: event.clientX, y: event.clientY })
      );
      const scroll_offset = {
        left: event.deltaX * scale,
        top: event.deltaY * scale
      };

      if (scroll_container === null) {
        window.scrollBy(scroll_offset);
      } else {
        scroll_container.scrollBy(scroll_offset);
      }
    };

    overlay.addEventListener('wheel', HandleWheel, { passive: false });

    return () => overlay.removeEventListener('wheel', HandleWheel);
  }, [own_host]);

  return (
    <>
      <div
        ref={overlay_ref}
        className="pointer-events-auto fixed inset-0 z-50 cursor-crosshair"
        onPointerMove={event =>
          SetTarget(ResolveTargetAt({ x: event.clientX, y: event.clientY }))
        }
      />
      <ControlHighlight element={target} />
      <div
        ref={bar_ref}
        tabIndex={-1}
        className="bg-background text-foreground pointer-events-none fixed top-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-md border px-3 py-2 text-sm outline-none"
      >
        <p aria-live="polite">{message ?? hint_text}</p>
        <Button
          ref={cancel_ref}
          className="pointer-events-auto"
          size="sm"
          variant="outline"
          onClick={OnCancel}
        >
          Cancel
        </Button>
      </div>
    </>
  );
}
