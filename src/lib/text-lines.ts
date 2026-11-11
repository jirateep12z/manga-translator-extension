// A letter or a decimal digit in any script. Neither pattern is global, so
// `.test` keeps no state between calls.
const LETTER_PATTERN = /\p{L}/u;
const DIGIT_PATTERN = /\p{Nd}/u;
const LINE_SEPARATOR = '\n';

// True when the line has a letter.
export function IsWordLine(line: string): boolean {
  return LETTER_PATTERN.test(line);
}

// True when the line has a digit and no letter, such as "4,150" or
// "5,800,000 / 800,000".
export function IsNumberLine(line: string): boolean {
  return DIGIT_PATTERN.test(line) && !LETTER_PATTERN.test(line);
}

// True when some line of the text is a word line and another is a number
// line, as in a status block that lists names and their numbers.
export function HasWordAndNumberLines(text: string): boolean {
  const lines = text.split(LINE_SEPARATOR);

  return lines.some(IsWordLine) && lines.some(IsNumberLine);
}
