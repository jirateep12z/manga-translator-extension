import type { DialogueLine } from '@/features/memory';
import type { RegionTranslation, TextRegion } from '@/services/database';
import { REPEATED_LINE_CORRECTION_HEADER } from '../constants/prompts';
import type { RepeatedLineViolation } from '../types/pipeline';

const MAX_JOINED_LINES = 3;
// The fewest letters a repeated translation needs to be reported. Shorter
// lines, such as an interjection ("อ๊ะ--") or a lone name, can repeat with
// another source text. Thai vowel and tone marks are not letters.
const MIN_REPEATED_LINE_LETTERS = 12;
const LETTER_PATTERN = /\p{L}/gu;
// Spacing, line breaks, punctuation, symbols, and letter case do not count
// when texts are compared.
const UNCOMPARED_CHARACTERS_PATTERN = /[^\p{L}\p{M}\p{N}]+/gu;

function CountLetters(text: string): number {
  return text.match(LETTER_PATTERN)?.length ?? 0;
}

function ToComparableText(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(UNCOMPARED_CHARACTERS_PATTERN, '');
}

function ListEarlierLineRuns(
  previous_lines: readonly DialogueLine[]
): Map<string, Set<string>> {
  const source_texts_by_text = new Map<string, Set<string>>();

  for (
    let start_index = 0;
    start_index < previous_lines.length;
    start_index++
  ) {
    let joined_text = '';
    let joined_source_text = '';

    for (const line of previous_lines.slice(
      start_index,
      start_index + MAX_JOINED_LINES
    )) {
      joined_text += ToComparableText(line.translated_text);
      joined_source_text += ToComparableText(line.source_text);

      const source_texts =
        source_texts_by_text.get(joined_text) ?? new Set<string>();

      source_texts.add(joined_source_text);
      source_texts_by_text.set(joined_text, source_texts);
    }
  }

  return source_texts_by_text;
}

function IsRepeatedLine(
  text: string,
  source_text: string,
  earlier_runs: ReadonlyMap<string, ReadonlySet<string>>
): boolean {
  if (CountLetters(text) < MIN_REPEATED_LINE_LETTERS) return false;

  const earlier_source_texts = earlier_runs.get(ToComparableText(text));

  // A translation that an earlier line of the same source text also has is
  // that line said again, not a copy.
  return (
    earlier_source_texts !== undefined &&
    !earlier_source_texts.has(ToComparableText(source_text))
  );
}

// Regions whose translation repeats the translation of 1 to MAX_JOINED_LINES
// consecutive earlier lines of another source text, as when the model copies
// lines of an earlier page instead of translating the region.
export function FindRepeatedLineViolations(input: {
  previous_lines: readonly DialogueLine[];
  regions: readonly TextRegion[];
  translations: readonly RegionTranslation[];
}): RepeatedLineViolation[] {
  const earlier_runs = ListEarlierLineRuns(input.previous_lines);
  const source_text_by_region_id = new Map(
    input.regions.map(region => [region.region_id, region.source_text])
  );

  return input.translations.flatMap(translation => {
    const source_text = source_text_by_region_id.get(translation.region_id);

    return source_text !== undefined &&
      IsRepeatedLine(translation.text, source_text, earlier_runs)
      ? [
          {
            region_id: translation.region_id,
            source_text,
            repeated_text: translation.text
          }
        ]
      : [];
  });
}

export function BuildRepeatedLineCorrectionText(
  violations: readonly RepeatedLineViolation[]
): string {
  return [
    REPEATED_LINE_CORRECTION_HEADER,
    ...violations.map(
      violation =>
        `- region ${violation.region_id}: translate ${JSON.stringify(violation.source_text)}, not ${JSON.stringify(violation.repeated_text)}`
    )
  ].join('\n');
}
