import {
  DECIMAL_DIGIT_PATTERN,
  MAX_CONTROL_LABEL_LENGTH
} from '../constants/next-chapter-control';

export function ReadNormalizedLabel(element: Element): string {
  return [
    element.getAttribute('aria-label'),
    element.getAttribute('title'),
    element.textContent
  ]
    .filter((part): part is string => part !== null && part !== '')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CONTROL_LABEL_LENGTH);
}

export function ToLabelKey(label: string): string {
  return label.split(DECIMAL_DIGIT_PATTERN, 1)[0].trim();
}
