export type ArrowKey = 'ArrowLeft' | 'ArrowRight';

const ARROW_KEY_CODES: Readonly<Record<ArrowKey, number>> = {
  ArrowLeft: 37,
  ArrowRight: 39
};
const KEY_PRESS_EVENT_TYPES = ['keydown', 'keyup'] as const;

function ReadComputedDirection(element: Element): string {
  return getComputedStyle(element).direction;
}

function IsRightToLeftReader(
  page_element: Element,
  ReadTextDirection: (element: Element) => string
): boolean {
  for (
    let element: Element | null = page_element;
    element !== null;
    element = element.parentElement
  ) {
    if (ReadTextDirection(element) === 'rtl') return true;
  }

  return false;
}

export function ReadForwardKey(
  page_element: Element | null,
  ReadTextDirection: (element: Element) => string = ReadComputedDirection
): ArrowKey | null {
  if (page_element === null) return null;

  return IsRightToLeftReader(page_element, ReadTextDirection)
    ? 'ArrowLeft'
    : 'ArrowRight';
}

export function DispatchArrowKey(
  target: EventTarget,
  arrow_key: ArrowKey
): void {
  for (const event_type of KEY_PRESS_EVENT_TYPES) {
    target.dispatchEvent(
      new KeyboardEvent(event_type, {
        key: arrow_key,
        code: arrow_key,
        keyCode: ARROW_KEY_CODES[arrow_key],
        bubbles: true,
        cancelable: true
      })
    );
  }
}
