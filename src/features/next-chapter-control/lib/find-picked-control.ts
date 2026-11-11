import type { ControlPick, FoundControl } from '../types/next-chapter-control';
import { ReadNormalizedLabel, ToLabelKey } from './control-label';
import { IsNewTabLink } from './is-new-tab-link';

export function QueryPageMatches(
  root: ParentNode,
  selector: string,
  own_host: Element
): HTMLElement[] | null {
  try {
    return Array.from(root.querySelectorAll(selector)).filter(
      (element): element is HTMLElement =>
        element instanceof HTMLElement && !own_host.contains(element)
    );
  } catch {
    return null;
  }
}

export function IsUsableControl(element: HTMLElement): boolean {
  return (
    !element.hasAttribute('disabled') &&
    element.getAttribute('aria-disabled') !== 'true' &&
    !IsNewTabLink(element)
  );
}

export function FindPickedControl(input: {
  root: ParentNode;
  own_host: Element;
  pick: ControlPick;
}): FoundControl {
  const matches = QueryPageMatches(
    input.root,
    input.pick.selector,
    input.own_host
  );

  if (matches === null) {
    return { element: null, match_count: 0, is_unusable: false };
  }

  const label_key = ToLabelKey(input.pick.label);
  const labeled_matches = matches.filter(
    match => ToLabelKey(ReadNormalizedLabel(match)) === label_key
  );
  const element = labeled_matches.find(IsUsableControl) ?? null;

  return {
    element,
    match_count: matches.length,
    is_unusable: element === null && labeled_matches.length > 0
  };
}
