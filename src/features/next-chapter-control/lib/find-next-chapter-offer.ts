import {
  NEXT_PAGE_WORD_PATTERN,
  PICKABLE_CONTROL_SELECTOR,
  WEB_LINK_PROTOCOLS
} from '../constants/next-chapter-control';
import type { ControlOffer } from '../types/next-chapter-control';
import { ReadNormalizedLabel } from './control-label';
import { IsUsableControl, QueryPageMatches } from './find-picked-control';
import { IsNextChapterLabel } from './is-next-chapter-label';
import { IsVisible } from './list-keyboard-candidates';

type LabeledControl = { element: HTMLElement; label: string };

function StaysOnSite(element: HTMLElement, page_hostname: string): boolean {
  return (
    !(element instanceof HTMLAnchorElement) ||
    (WEB_LINK_PROTOCOLS.has(element.protocol) &&
      element.hostname === page_hostname)
  );
}

function IsNextLink({ element, label }: LabeledControl): boolean {
  return (
    element instanceof HTMLAnchorElement &&
    element.relList.contains('next') &&
    label !== '' &&
    !NEXT_PAGE_WORD_PATTERN.test(label)
  );
}

export function FindNextChapterOffer(input: {
  root: ParentNode;
  own_host: Element;
  page_hostname: string;
  BuildSelector: (element: HTMLElement) => string | null;
}): ControlOffer | null {
  const { root, own_host, page_hostname, BuildSelector } = input;
  const matches =
    QueryPageMatches(root, PICKABLE_CONTROL_SELECTOR, own_host) ?? [];
  const labeled_controls = matches
    .map(element => ({ element, label: ReadNormalizedLabel(element) }))
    .filter(control => IsNextChapterLabel(control.label) || IsNextLink(control))
    .filter(
      ({ element }) =>
        IsUsableControl(element) &&
        StaysOnSite(element, page_hostname) &&
        IsVisible(element)
    );
  const ordered_controls = [
    ...labeled_controls.filter(({ label }) => IsNextChapterLabel(label)),
    ...labeled_controls.filter(({ label }) => !IsNextChapterLabel(label))
  ];

  for (const { element, label } of ordered_controls) {
    const selector = BuildSelector(element);

    if (selector !== null) return { element, selector, label };
  }

  return null;
}
