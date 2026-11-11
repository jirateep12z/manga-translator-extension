import type {
  ChapterPreloadSession,
  OpenedChapter
} from '../types/chapter-preload';

// A run on the chapter that the session started from, or on one it prepared,
// never meets the session's own run.
export function IsChapterInPreloadSession(
  session: ChapterPreloadSession,
  chapter: OpenedChapter
): boolean {
  return (
    chapter.page_hostname === session.source_hostname &&
    (chapter.chapter_number === session.source_chapter_number ||
      session.prepared_chapter_numbers.includes(chapter.chapter_number))
  );
}
