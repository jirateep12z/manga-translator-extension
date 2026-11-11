import {
  IMAGE_ACCEPT_HEADER,
  IMAGE_FETCH_TIMEOUT_MS
} from '@/features/translation-pipeline/constants/pipeline';
import type { ReadPageImageMessage } from '@/features/translation-pipeline/types/pipeline';
import { IsOwnExtensionSender } from '@/lib/extension-sender';
import { IsRecord } from '@/lib/is-record';
import { IsSameOrigin } from '@/lib/is-same-origin';
import { ReadInlineImage } from './image-source-reader.service';

function IsReadPageImageMessage(
  message: unknown
): message is ReadPageImageMessage {
  return (
    IsRecord(message) &&
    message.action === 'read-page-image' &&
    typeof message.image_url === 'string'
  );
}

export function HandlePageImageMessage(
  message: unknown,
  sender: chrome.runtime.MessageSender,
  SendResponse: (response: unknown) => void
): boolean {
  if (!IsOwnExtensionSender(sender) || !IsReadPageImageMessage(message)) {
    return false;
  }

  if (!IsSameOrigin(message.image_url, location.href)) {
    SendResponse(null);

    return false;
  }

  void ReadInlineImage(message.image_url, {
    headers: { Accept: IMAGE_ACCEPT_HEADER },
    signal: AbortSignal.timeout(IMAGE_FETCH_TIMEOUT_MS)
  }).then(SendResponse);

  return true;
}
