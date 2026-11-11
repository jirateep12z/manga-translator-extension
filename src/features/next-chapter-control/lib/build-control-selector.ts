import {
  DECIMAL_DIGIT_PATTERN,
  MAX_SELECTOR_ANCESTOR_DEPTH,
  MAX_SELECTOR_LENGTH,
  MAX_STABLE_TOKEN_LENGTH
} from '../constants/next-chapter-control';
import { ReadNormalizedLabel, ToLabelKey } from './control-label';
import { QueryPageMatches } from './find-picked-control';

const ATTRIBUTE_NAMES_BEFORE_DATA = ['rel', 'role'] as const;
const ATTRIBUTE_NAMES_AFTER_DATA = ['aria-label', 'title'] as const;

type SelectorStep = {
  tag: string;
  id_part: string;
  attribute_parts: string[];
  class_parts: string[];
};

function IsStableToken(value: string): boolean {
  return (
    value !== '' &&
    value.length <= MAX_STABLE_TOKEN_LENGTH &&
    !DECIMAL_DIGIT_PATTERN.test(value)
  );
}

function ReadAttributePart(element: Element, name: string): string | null {
  const value = element.getAttribute(name);

  return value !== null && IsStableToken(name) && IsStableToken(value)
    ? `[${CSS.escape(name)}="${CSS.escape(value)}"]`
    : null;
}

function ReadStep(element: Element): SelectorStep {
  const data_attribute_names = element
    .getAttributeNames()
    .filter(name => name.startsWith('data-'));
  const attribute_names = [
    ...ATTRIBUTE_NAMES_BEFORE_DATA,
    ...data_attribute_names,
    ...ATTRIBUTE_NAMES_AFTER_DATA
  ];

  return {
    tag: CSS.escape(element.localName),
    id_part: IsStableToken(element.id) ? `#${CSS.escape(element.id)}` : '',
    attribute_parts: attribute_names
      .map(name => ReadAttributePart(element, name))
      .filter((part): part is string => part !== null),
    class_parts: Array.from(element.classList)
      .filter(IsStableToken)
      .map(token => `.${CSS.escape(token)}`)
  };
}

function ToFullStep(step: SelectorStep): string {
  return `${step.tag}${step.id_part}${step.attribute_parts.join('')}${step.class_parts.join('')}`;
}

function ToAncestorStep(step: SelectorStep): string {
  return `${step.tag}${step.id_part}${step.class_parts.join('')}`;
}

function ListOwnCandidates(step: SelectorStep): string[] {
  const candidates: string[] = [];

  if (step.id_part !== '') candidates.push(`${step.tag}${step.id_part}`);

  for (const attribute_part of step.attribute_parts) {
    candidates.push(`${step.tag}${attribute_part}`);
  }

  if (step.class_parts.length > 0) {
    candidates.push(`${step.tag}${step.class_parts.join('')}`);
  }

  candidates.push(ToFullStep(step));

  return candidates;
}

function ListSelectorAncestors(element: Element): Element[] {
  const ancestors: Element[] = [];
  let ancestor = element.parentElement;

  while (
    ancestor !== null &&
    ancestors.length < MAX_SELECTOR_ANCESTOR_DEPTH &&
    ancestor.localName !== 'body' &&
    ancestor.localName !== 'html'
  ) {
    ancestors.push(ancestor);
    ancestor = ancestor.parentElement;
  }

  return ancestors;
}

function ReadNthOfType(element: Element): number {
  let position = 1;
  let sibling = element.previousElementSibling;

  while (sibling !== null) {
    if (sibling.localName === element.localName) position += 1;
    sibling = sibling.previousElementSibling;
  }

  return position;
}

export function BuildControlSelector(input: {
  element: HTMLElement;
  root: ParentNode;
  own_host: Element;
}): string | null {
  const { element, root, own_host } = input;
  const label_key = ToLabelKey(ReadNormalizedLabel(element));
  const IsAccepted = (selector: string): boolean => {
    if (selector.length > MAX_SELECTOR_LENGTH) return false;

    const matches = QueryPageMatches(root, selector, own_host);

    return (
      matches !== null &&
      matches.includes(element) &&
      matches.filter(
        match => ToLabelKey(ReadNormalizedLabel(match)) === label_key
      ).length === 1
    );
  };
  const own_step = ReadStep(element);
  const own_selector = ListOwnCandidates(own_step).find(IsAccepted);

  if (own_selector !== undefined) return own_selector;

  const climbed_ancestors: Element[] = [];
  const path = [ToFullStep(own_step)];

  for (const ancestor of ListSelectorAncestors(element)) {
    const ancestor_step = ReadStep(ancestor);

    climbed_ancestors.push(ancestor);
    path.unshift(ToAncestorStep(ancestor_step));

    const selector = path.join(' ');

    if (IsAccepted(selector)) return selector;
    if (ancestor_step.id_part !== '') break;
  }

  const positional_selector = [
    `${ToFullStep(own_step)}:nth-of-type(${ReadNthOfType(element)})`,
    ...climbed_ancestors.map(
      ancestor =>
        `${ToAncestorStep(ReadStep(ancestor))}:nth-of-type(${ReadNthOfType(ancestor)})`
    )
  ]
    .reverse()
    .join(' > ');

  return IsAccepted(positional_selector) ? positional_selector : null;
}
