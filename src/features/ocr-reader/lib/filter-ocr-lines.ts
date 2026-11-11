import type { OcrLine } from '@/features/ocr-engine';
import { IsNumberLine, IsWordLine } from '@/lib/text-lines';
import type { BboxPx } from '@/services/database';
import {
  DIALOGUE_PUNCTUATION_PATTERN,
  FURIGANA_INSIDE_TOLERANCE_RATIO,
  FURIGANA_MAX_THICKNESS_RATIO,
  FURIGANA_MIN_OVERLAP_RATIO,
  FURIGANA_OUTSIDE_TOLERANCE_RATIO,
  KANA_LETTER_PATTERN,
  MIN_LINE_SCORE,
  MIN_SHORT_LINE_SCORE,
  SHORT_LINE_MAX_LETTERS
} from '../constants/ocr-reader';
import {
  ComputeHorizontalOverlapPx,
  ComputeVerticalOverlapPx,
  ReadBoxBottom,
  ReadBoxRight
} from './box-geometry';
import { GroupOcrLines } from './group-ocr-lines';
import { ReadLetters } from './read-letters';

// A number line has no letters, so it needs the short-line score.
function IsConfidentLine(line: OcrLine): boolean {
  const letter_count = ReadLetters(line.text).length;

  if (letter_count === 0) {
    return IsNumberLine(line.text) && line.score >= MIN_SHORT_LINE_SCORE;
  }

  const min_score =
    letter_count <= SHORT_LINE_MAX_LETTERS &&
    !DIALOGUE_PUNCTUATION_PATTERN.test(line.text)
      ? MIN_SHORT_LINE_SCORE
      : MIN_LINE_SCORE;

  return line.score >= min_score;
}

function IsFaintShortLine(line: OcrLine): boolean {
  const letter_count = ReadLetters(line.text).length;

  return (
    letter_count > 0 &&
    letter_count <= SHORT_LINE_MAX_LETTERS &&
    line.score >= MIN_LINE_SCORE &&
    !IsConfidentLine(line)
  );
}

function IsKanaOnly(line: OcrLine): boolean {
  const letters = ReadLetters(line.text);

  return (
    letters.length > 0 &&
    letters.every(letter => KANA_LETTER_PATTERN.test(letter))
  );
}

// Furigana sits just right of a vertical main line. Engine boxes are padded,
// so its box may start well inside the main line's box.
function IsBesideVerticalLine(candidate: BboxPx, main: BboxPx): boolean {
  const main_right = ReadBoxRight(main);

  return (
    candidate.width_px <= FURIGANA_MAX_THICKNESS_RATIO * main.width_px &&
    main_right - candidate.width_px * FURIGANA_INSIDE_TOLERANCE_RATIO <=
      candidate.x_px &&
    candidate.x_px <=
      main_right + main.width_px * FURIGANA_OUTSIDE_TOLERANCE_RATIO &&
    ComputeVerticalOverlapPx(candidate, main) >=
      FURIGANA_MIN_OVERLAP_RATIO * candidate.height_px
  );
}

function IsAboveHorizontalLine(candidate: BboxPx, main: BboxPx): boolean {
  const candidate_bottom = ReadBoxBottom(candidate);

  return (
    candidate.height_px <= FURIGANA_MAX_THICKNESS_RATIO * main.height_px &&
    main.y_px - main.height_px * FURIGANA_OUTSIDE_TOLERANCE_RATIO <=
      candidate_bottom &&
    candidate_bottom <=
      main.y_px + candidate.height_px * FURIGANA_INSIDE_TOLERANCE_RATIO &&
    ComputeHorizontalOverlapPx(candidate, main) >=
      FURIGANA_MIN_OVERLAP_RATIO * candidate.width_px
  );
}

// The main line has words, so a kana caption above a number stays.
function IsFurigana(
  lines: readonly OcrLine[],
  candidate_index: number
): boolean {
  const candidate = lines[candidate_index];

  if (!IsKanaOnly(candidate)) return false;

  return lines.some(
    (main, main_index) =>
      main_index !== candidate_index &&
      IsWordLine(main.text) &&
      (main.is_vertical
        ? IsBesideVerticalLine(candidate.bbox_px, main.bbox_px)
        : IsAboveHorizontalLine(candidate.bbox_px, main.bbox_px))
  );
}

// The faint lines that group with the kept lines of one speech region: the
// group has a kept word line, and its kept lines stay one group without the
// faint lines, so a faint line never joins two regions.
function SelectGroupedFaintLines(
  kept_lines: readonly OcrLine[],
  faint_lines: readonly OcrLine[]
): OcrLine[] {
  const kept_line_set = new Set(kept_lines);

  return GroupOcrLines([...kept_lines, ...faint_lines]).flatMap(group => {
    const group_kept_lines = group.filter(line => kept_line_set.has(line));
    const is_one_region =
      group_kept_lines.some(line => IsWordLine(line.text)) &&
      GroupOcrLines(group_kept_lines).length === 1;

    return is_one_region ? group.filter(line => !kept_line_set.has(line)) : [];
  });
}

export function FilterOcrLines(lines: readonly OcrLine[]): OcrLine[] {
  const confident_lines = lines.filter(IsConfidentLine);
  const kept_lines = confident_lines.filter(
    (_, line_index) => !IsFurigana(confident_lines, line_index)
  );
  // A faint line is also checked against the other faint lines, so the
  // reading beside a faint short column stays out.
  const scored_lines = lines.filter(
    line => IsConfidentLine(line) || IsFaintShortLine(line)
  );
  const faint_lines = scored_lines.filter(
    (line, line_index) =>
      IsFaintShortLine(line) && !IsFurigana(scored_lines, line_index)
  );
  const text_line_set = new Set([
    ...kept_lines,
    ...SelectGroupedFaintLines(kept_lines, faint_lines)
  ]);

  return lines.filter(line => text_line_set.has(line));
}
