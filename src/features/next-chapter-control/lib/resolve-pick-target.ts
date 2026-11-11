import { PICKABLE_CONTROL_SELECTOR } from '../constants/next-chapter-control';

export function ResolvePickTarget(element: Element): HTMLElement | null {
  let target: Element | null =
    element.closest(PICKABLE_CONTROL_SELECTOR) ?? element;

  while (target !== null && !(target instanceof HTMLElement)) {
    target = target.parentElement;
  }

  return target;
}
