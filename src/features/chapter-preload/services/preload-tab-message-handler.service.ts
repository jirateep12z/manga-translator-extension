import { IsOwnExtensionSender } from '@/lib/extension-sender';
import { IsRecord } from '@/lib/is-record';
import { IsChapterPreloadStatusMessage } from '../lib/chapter-preload-guards';
import type {
  ChapterPreloadResponse,
  GoToNextChapterResponse,
  PreloadCommandTarget,
  PreloadRevealResponse,
  PreloadStartResponse,
  TurnPreloadPageBackResponse,
  TurnPreloadPageResponse
} from '../types/chapter-preload';

export function CreatePreloadTabMessageHandler(
  GetTarget: () => PreloadCommandTarget | null
): (
  message: unknown,
  sender: chrome.runtime.MessageSender,
  SendResponse: (response: unknown) => void
) => boolean {
  return (message, sender, SendResponse) => {
    if (!IsOwnExtensionSender(sender) || !IsRecord(message)) return false;

    switch (message.action) {
      case 'go-to-next-chapter': {
        const target = GetTarget();

        if (target === null) {
          SendResponse({ accepted: false } satisfies GoToNextChapterResponse);
          break;
        }

        target.GoToNextChapter().then(
          outcome =>
            SendResponse(
              (outcome === 'clicked' || outcome === 'tab-shown'
                ? { accepted: true }
                : {
                    accepted: false,
                    reason: outcome
                  }) satisfies GoToNextChapterResponse
            ),
          () =>
            SendResponse({ accepted: false } satisfies GoToNextChapterResponse)
        );

        return true;
      }

      case 'turn-preload-page': {
        const target = GetTarget();

        if (target === null) {
          SendResponse({ accepted: false } satisfies TurnPreloadPageResponse);
          break;
        }

        target.TurnPreloadPage().then(
          outcome =>
            SendResponse(
              (outcome === 'clicked'
                ? { accepted: true }
                : {
                    accepted: false,
                    reason: outcome
                  }) satisfies TurnPreloadPageResponse
            ),
          () =>
            SendResponse({ accepted: false } satisfies TurnPreloadPageResponse)
        );

        return true;
      }

      case 'turn-preload-page-back': {
        const target = GetTarget();

        if (target === null) {
          SendResponse({
            accepted: false
          } satisfies TurnPreloadPageBackResponse);
          break;
        }

        SendResponse(
          (target.TurnPreloadPageBack()
            ? { accepted: true }
            : {
                accepted: false,
                reason: 'at-start'
              }) satisfies TurnPreloadPageBackResponse
        );
        break;
      }

      case 'start-preload-translation': {
        const target = GetTarget();

        if (target === null) {
          SendResponse({ accepted: false } satisfies PreloadStartResponse);
          break;
        }

        const refusal = target.StartPreloadTranslation();

        SendResponse(
          (refusal === null
            ? { accepted: true }
            : {
                accepted: false,
                reason: refusal
              }) satisfies PreloadStartResponse
        );
        break;
      }

      // Answered after the scroll, so the background keeps the window shown
      // until the reveal ends.
      case 'reveal-preload-pages': {
        const target = GetTarget();

        if (target === null) {
          SendResponse({ accepted: false } satisfies PreloadRevealResponse);
          break;
        }

        target.RevealPages().then(
          outcome =>
            SendResponse({
              accepted: true,
              outcome
            } satisfies PreloadRevealResponse),
          () =>
            SendResponse({ accepted: false } satisfies PreloadRevealResponse)
        );

        return true;
      }

      case 'release-preload-tab': {
        const target = GetTarget();

        target?.ReleasePreloadTab();
        SendResponse({
          accepted: target !== null
        } satisfies ChapterPreloadResponse);
        break;
      }

      case 'chapter-preload-status': {
        if (!IsChapterPreloadStatusMessage(message)) return false;

        const target = GetTarget();

        target?.ShowPreloadStatus(message.status);
        SendResponse({
          accepted: target !== null
        } satisfies ChapterPreloadResponse);
        break;
      }
    }

    return false;
  };
}
