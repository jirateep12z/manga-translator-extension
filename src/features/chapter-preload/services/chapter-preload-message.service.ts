import { IsOwnExtensionSender } from '@/lib/extension-sender';
import { IsRecord } from '@/lib/is-record';
import { ReadHttpUrl } from '@/lib/read-http-url';
import {
  IsCancelChapterPreloadMessage,
  IsGetPreloadTabRoleMessage,
  IsRecordChapterPageCountMessage,
  IsRequestChapterPreloadMessage
} from '../lib/chapter-preload-guards';
import type {
  CancelChapterPreloadMessage,
  ChapterPreloadResponse,
  OpenedChapter,
  PreloadTabRoleResponse
} from '../types/chapter-preload';
import type { ChapterPreloadManager } from './chapter-preload-session.service';

type RuntimeMessageHandler = (
  message: unknown,
  sender: chrome.runtime.MessageSender,
  SendResponse: (response: unknown) => void
) => boolean;

function Respond(
  pending_result: Promise<boolean>,
  SendResponse: (response: unknown) => void
): void {
  pending_result
    .then(accepted =>
      SendResponse({ accepted } satisfies ChapterPreloadResponse)
    )
    .catch(() =>
      SendResponse({ accepted: false } satisfies ChapterPreloadResponse)
    );
}

// The hostname comes from the sender tab, not from the message.
function ReadOpenedChapter(
  message: CancelChapterPreloadMessage,
  sender_url: string | undefined
): OpenedChapter | null {
  if (message.chapter_number === undefined || sender_url === undefined) {
    return null;
  }

  const page_url = ReadHttpUrl(sender_url);

  return page_url === null
    ? null
    : {
        chapter_number: message.chapter_number,
        page_hostname: page_url.hostname
      };
}

// The source tab and its URL come from the sender, not the message.
export function CreateChapterPreloadMessageHandler(
  manager: ChapterPreloadManager
): RuntimeMessageHandler {
  return (message, sender, SendResponse) => {
    if (!IsOwnExtensionSender(sender)) return false;

    if (IsRequestChapterPreloadMessage(message)) {
      const source_tab = sender.tab;

      if (
        typeof source_tab?.id !== 'number' ||
        typeof source_tab.windowId !== 'number' ||
        typeof source_tab.url !== 'string'
      ) {
        SendResponse({ accepted: false } satisfies ChapterPreloadResponse);

        return false;
      }

      Respond(
        manager.RequestPreload({
          series_id: message.series_id,
          chapter_number: message.chapter_number,
          source_tab_id: source_tab.id,
          source_window_id: source_tab.windowId,
          source_url: source_tab.url
        }),
        SendResponse
      );

      return true;
    }

    if (IsGetPreloadTabRoleMessage(message)) {
      const sender_tab = sender.tab;

      if (
        typeof sender_tab?.id !== 'number' ||
        typeof sender_tab.windowId !== 'number'
      ) {
        SendResponse({
          is_preload_tab: false
        } satisfies PreloadTabRoleResponse);

        return false;
      }

      manager
        .IsPreloadTab(sender_tab.id, sender_tab.windowId)
        .catch(() => false)
        .then(is_preload_tab =>
          SendResponse({ is_preload_tab } satisfies PreloadTabRoleResponse)
        );

      return true;
    }

    if (IsCancelChapterPreloadMessage(message)) {
      Respond(
        manager.CancelPreload(
          message.series_id,
          sender.tab?.windowId ?? null,
          ReadOpenedChapter(message, sender.tab?.url)
        ),
        SendResponse
      );

      return true;
    }

    if (IsRecordChapterPageCountMessage(message)) {
      const page_url =
        typeof sender.tab?.url === 'string'
          ? ReadHttpUrl(sender.tab.url)
          : null;

      if (page_url === null) {
        SendResponse({ accepted: false } satisfies ChapterPreloadResponse);

        return false;
      }

      Respond(
        manager.RecordChapterPageCount(
          {
            series_id: message.series_id,
            chapter_number: message.chapter_number,
            page_hostname: page_url.hostname
          },
          message.page_count
        ),
        SendResponse
      );

      return true;
    }

    if (IsRecord(message) && message.action === 'record-chapter-page-count') {
      SendResponse({ accepted: false } satisfies ChapterPreloadResponse);

      return false;
    }

    return false;
  };
}
