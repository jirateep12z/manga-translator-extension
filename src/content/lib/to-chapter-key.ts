export function ToChapterKey(
  chapter_url: string,
  chapter_number: string | null
): string {
  return `${chapter_url}\n${chapter_number ?? ''}`;
}
