import type { PreloadEndReason } from '@/features/chapter-preload';
import {
  CHAPTER_NOT_OPENED_TEXT,
  CONTROL_NOT_FOUND_TEXT,
  NEXT_PAGE_LEFT_CHAPTER_TEXT,
  NOT_PICKED_TEXT,
  SAVE_FAILED_TEXT,
  TEST_NOT_FOUND_TEXT
} from '../constants/next-chapter-control';
import type {
  ControlKind,
  ControlProblem
} from '../types/next-chapter-control';

export function ResolveControlProblemText(input: {
  control_kind: ControlKind;
  own_problem: ControlProblem | null;
  is_loaded: boolean;
  has_pick: boolean;
  end_reason: PreloadEndReason | null;
}): string | null {
  if (input.own_problem === 'save-failed') return SAVE_FAILED_TEXT;
  if (input.own_problem === 'test-not-found') return TEST_NOT_FOUND_TEXT;
  if (input.control_kind === 'next-page') {
    return input.end_reason === 'left-chapter'
      ? NEXT_PAGE_LEFT_CHAPTER_TEXT
      : null;
  }

  if (input.is_loaded && !input.has_pick) return NOT_PICKED_TEXT;
  if (input.end_reason === 'next-control-not-found') {
    return CONTROL_NOT_FOUND_TEXT;
  }

  if (input.end_reason === 'next-chapter-not-opened') {
    return CHAPTER_NOT_OPENED_TEXT;
  }

  return null;
}
