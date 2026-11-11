import {
  EnableSeriesAutoTranslateIfUnset,
  SetSeriesAutoTranslate
} from '@/features/memory';
import { IsOwnExtensionSender } from '@/lib/extension-sender';
import type { SeriesRecord } from '@/services/database';
import {
  IsEnableSeriesAutoTranslateIfUnsetMessage,
  IsSetSeriesAutoTranslateMessage
} from '../lib/port-message-guards';
import type {
  EnableSeriesAutoTranslateIfUnsetMessage,
  SetSeriesAutoTranslateMessage,
  SetSeriesAutoTranslateResponse
} from '../types/series-auto-translate';

type AutoTranslateUpdate = {
  action: (
    SetSeriesAutoTranslateMessage | EnableSeriesAutoTranslateIfUnsetMessage
  )['action'];
  series_id: string;
  Save: () => Promise<SeriesRecord>;
};

function ReadAutoTranslateUpdate(message: unknown): AutoTranslateUpdate | null {
  if (IsSetSeriesAutoTranslateMessage(message)) {
    return {
      action: message.action,
      series_id: message.series_id,
      Save: () =>
        SetSeriesAutoTranslate(
          message.series_id,
          message.is_auto_translate_enabled
        )
    };
  }

  if (IsEnableSeriesAutoTranslateIfUnsetMessage(message)) {
    return {
      action: message.action,
      series_id: message.series_id,
      Save: () => EnableSeriesAutoTranslateIfUnset(message.series_id)
    };
  }

  return null;
}

export function HandleSeriesAutoTranslateMessage(
  message: unknown,
  sender: chrome.runtime.MessageSender,
  SendResponse: (response: unknown) => void
): boolean {
  const update = ReadAutoTranslateUpdate(message);

  if (!update || !IsOwnExtensionSender(sender)) return false;

  update
    .Save()
    .then(series =>
      SendResponse({
        success: true,
        is_auto_translate_enabled: series.is_auto_translate_enabled === true
      } satisfies SetSeriesAutoTranslateResponse)
    )
    .catch(() => {
      console.error('[background] set-series-auto-translate', {
        action: update.action,
        series_id: update.series_id,
        outcome: 'failed'
      });
      SendResponse({ success: false } satisfies SetSeriesAutoTranslateResponse);
    });

  return true;
}
