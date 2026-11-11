import { ReadStoredControlPickedAt } from '@/features/next-chapter-control';
import { ReadSettings } from '@/features/settings';
import { ListChapterPageTranslations } from '@/features/translation-cache';
import { IsRecord } from '@/lib/is-record';
import {
  CHAPTER_PRELOAD_PAGE_COUNTS_KEY,
  CHAPTER_PRELOAD_SESSION_KEY,
  STATUS_POLL_INTERVAL_MS
} from '../constants/chapter-preload';
import {
  AddChapterPageCount,
  ReadRecordedPageCountEntry
} from '../lib/chapter-page-counts';
import type { ChapterPreloadSession } from '../types/chapter-preload';
import type { ChapterPreloadDependencies } from './chapter-preload-session.service';

export function CreateChromePreloadDependencies(): ChapterPreloadDependencies {
  return {
    CreateWindow: async url => {
      const created_window = await chrome.windows.create({
        url,
        state: 'minimized',
        focused: false
      });
      const tab_id = created_window?.tabs?.[0]?.id;

      if (
        typeof created_window?.id !== 'number' ||
        typeof tab_id !== 'number'
      ) {
        throw new Error('Preload window has no tab.');
      }

      return { window_id: created_window.id, tab_id };
    },
    RemoveWindow: async window_id => {
      await chrome.windows.remove(window_id);
    },
    IsWindowMinimized: async window_id =>
      (await chrome.windows.get(window_id)).state === 'minimized',
    MinimizeWindow: async window_id => {
      await chrome.windows.update(window_id, { state: 'minimized' });
    },
    // A window restored behind others can count as hidden, so it is focused.
    RestoreWindow: async window_id => {
      await chrome.windows.update(window_id, {
        state: 'normal',
        focused: true
      });
    },
    SendTabMessage: (tab_id, message) =>
      chrome.tabs.sendMessage(tab_id, message),
    ReadPreloadSettings: async () => {
      const settings = await ReadSettings();

      return {
        is_enabled: settings.is_enabled,
        chapter_count: settings.next_chapter_preload_count,
        enabled_hostnames: settings.enabled_hostnames
      };
    },
    ReadStoredSession: async () => {
      const stored = await chrome.storage.session.get(
        CHAPTER_PRELOAD_SESSION_KEY
      );
      const value: unknown = stored?.[CHAPTER_PRELOAD_SESSION_KEY];

      return IsRecord(value) ? (value as ChapterPreloadSession) : null;
    },
    WriteStoredSession: async session => {
      if (session === null) {
        await chrome.storage.session.remove(CHAPTER_PRELOAD_SESSION_KEY);

        return;
      }

      await chrome.storage.session.set({
        [CHAPTER_PRELOAD_SESSION_KEY]: session
      });
    },
    ReadChapterPreparation: async chapter => {
      const [stored, settings] = await Promise.all([
        chrome.storage.local.get(CHAPTER_PRELOAD_PAGE_COUNTS_KEY),
        ReadSettings()
      ]);
      const saved_translations = await ListChapterPageTranslations({
        series_id: chapter.series_id,
        chapter_number: chapter.chapter_number,
        target_language: settings.target_language,
        page_hostname: chapter.page_hostname
      });
      const recorded = ReadRecordedPageCountEntry(
        stored?.[CHAPTER_PRELOAD_PAGE_COUNTS_KEY],
        chapter
      );

      return {
        recorded_page_count: recorded?.page_count ?? null,
        recorded_at_ms: recorded?.recorded_at_ms ?? null,
        saved_page_indexes: new Set(
          saved_translations.map(record => record.page_index)
        )
      };
    },
    // Only the background writes page counts, and the manager runs one
    // operation at a time, so writes never race.
    WriteChapterPageCount: async (chapter, page_count) => {
      const stored = await chrome.storage.local.get(
        CHAPTER_PRELOAD_PAGE_COUNTS_KEY
      );

      await chrome.storage.local.set({
        [CHAPTER_PRELOAD_PAGE_COUNTS_KEY]: AddChapterPageCount(
          stored?.[CHAPTER_PRELOAD_PAGE_COUNTS_KEY],
          chapter,
          page_count,
          Date.now()
        )
      });
    },
    ReadNextPagePickedAt: hostname =>
      ReadStoredControlPickedAt('next-page', hostname),
    StartTicker: OnTick => {
      const interval_id = setInterval(OnTick, STATUS_POLL_INTERVAL_MS);

      return () => clearInterval(interval_id);
    },
    NowMs: () => Date.now(),
    CreateSessionId: () => crypto.randomUUID()
  };
}
