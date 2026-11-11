import {
  MAX_NEXT_CHAPTER_PRELOAD_COUNT,
  MAX_PRESET_NEXT_CHAPTER_PRELOAD_COUNT
} from '../constants/settings';

export const CUSTOM_PRELOAD_CHOICE = 'custom';
export const CUSTOM_PRELOAD_COUNT_ERROR = `Enter a whole number from 1 to ${MAX_NEXT_CHAPTER_PRELOAD_COUNT}.`;

const ASCII_DIGITS_PATTERN = /^[0-9]+$/;

export type CustomPreloadCountValidation =
  { is_valid: true; count: number } | { is_valid: false; error: string };

export function ResolvePreloadCountChoice(count: number): string {
  return count > MAX_PRESET_NEXT_CHAPTER_PRELOAD_COUNT
    ? CUSTOM_PRELOAD_CHOICE
    : String(count);
}

// Accepts only ASCII digits, so "1e1", "+5", and "0x10" are not read as
// numbers.
export function ValidateCustomPreloadCount(
  text: string
): CustomPreloadCountValidation {
  const trimmed_text = text.trim();
  const count = ASCII_DIGITS_PATTERN.test(trimmed_text)
    ? Number(trimmed_text)
    : Number.NaN;

  if (count >= 1 && count <= MAX_NEXT_CHAPTER_PRELOAD_COUNT) {
    return { is_valid: true, count };
  }

  return { is_valid: false, error: CUSTOM_PRELOAD_COUNT_ERROR };
}
