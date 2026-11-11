import { KEYBOARD_CANDIDATE_SELECTOR } from '../constants/next-chapter-control';

export function IsVisible(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect();

  return (
    rect.width > 0 &&
    rect.height > 0 &&
    getComputedStyle(element).visibility !== 'hidden'
  );
}

export function ListKeyboardCandidates(
  root: ParentNode,
  own_host: Element
): HTMLElement[] {
  return Array.from(root.querySelectorAll(KEYBOARD_CANDIDATE_SELECTOR)).filter(
    (element): element is HTMLElement =>
      element instanceof HTMLElement &&
      !own_host.contains(element) &&
      IsVisible(element)
  );
}
