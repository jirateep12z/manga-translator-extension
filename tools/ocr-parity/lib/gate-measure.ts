import {
  VERTICAL_LINE_MIN_ASPECT_RATIO,
  type OcrLine,
  type OcrRecognizer
} from '@/features/ocr-engine';
import { FilterOcrLines } from '@/features/ocr-reader';
import { ToAxisAlignedBox } from './match-reference-lines';
import type { ReferenceLine } from './parity-groups';
import { MIN_REFERENCE_SCORE } from './parity-groups';

// Not global, so `.test` keeps no state between calls.
const HANGUL_LETTER_PATTERN = /\p{Script=Hangul}/u;

function ToReferenceOcrLine(line: ReferenceLine): OcrLine {
  const bbox_px = ToAxisAlignedBox(line.poly);

  return {
    bbox_px,
    text: line.text,
    score: line.score,
    is_vertical:
      bbox_px.height_px / bbox_px.width_px >= VERTICAL_LINE_MIN_ASPECT_RATIO
  };
}

export function SelectCountedReferenceLines(
  lines: readonly ReferenceLine[]
): ReferenceLine[] {
  // FilterOcrLines returns the line objects it keeps, so identity maps them
  // back to their reference lines.
  const reference_by_ocr_line = new Map<OcrLine, ReferenceLine>(
    lines.map(line => [ToReferenceOcrLine(line), line])
  );
  const kept_references = new Set(
    FilterOcrLines([...reference_by_ocr_line.keys()]).map(ocr_line =>
      reference_by_ocr_line.get(ocr_line)
    )
  );

  return lines.filter(
    line => kept_references.has(line) && line.score >= MIN_REFERENCE_SCORE
  );
}

export function HasHangulLetter(text: string): boolean {
  return HANGUL_LETTER_PATTERN.test(text);
}

export function IsRecognizerChecked(
  expected_recognizer: OcrRecognizer,
  counted_lines: readonly ReferenceLine[]
): boolean {
  return (
    expected_recognizer === 'general' ||
    counted_lines.some(line => HasHangulLetter(line.text))
  );
}
