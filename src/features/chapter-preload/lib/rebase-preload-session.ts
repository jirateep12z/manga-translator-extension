import type {
  ChapterPreloadSession,
  OpenedChapter
} from '../types/chapter-preload';
import { IsChapterInPreloadSession } from './is-chapter-in-preload-session';

// Moves a running session to a chapter that it started from or prepared.
// Navigation, waiting, reveal, and run state stay as they were.
export function RebasePreloadSession(
  session: ChapterPreloadSession,
  request: OpenedChapter & { source_tab_id: number },
  chapter_count: number
): ChapterPreloadSession | null {
  if (!IsChapterInPreloadSession(session, request)) return null;

  if (request.chapter_number === session.source_chapter_number) {
    return {
      ...session,
      source_tab_id: request.source_tab_id,
      target_chapter_count: chapter_count
    };
  }

  const prepared_index = session.prepared_chapter_numbers.indexOf(
    request.chapter_number
  );

  return {
    ...session,
    source_chapter_number: request.chapter_number,
    source_tab_id: request.source_tab_id,
    prepared_chapter_numbers: session.prepared_chapter_numbers.slice(
      prepared_index + 1
    ),
    target_chapter_count: chapter_count
  };
}
