import { IsRecord } from '@/lib/is-record';
import { SendTabMessage } from '@/lib/messaging';
import { PAGE_IMAGE_REPLY_TIMEOUT_MS } from '../constants/pipeline';
import { DecodeBase64ToBlob } from '../lib/image-bytes';
import type { InlineImage, ReadPageImageMessage } from '../types/pipeline';

function IsInlineImage(value: unknown): value is InlineImage {
  return (
    IsRecord(value) &&
    typeof value.image_base64 === 'string' &&
    typeof value.mime_type === 'string'
  );
}

function RequestPageImage(
  tab_id: number,
  image_url: string,
  signal: AbortSignal
): Promise<unknown> {
  const message: ReadPageImageMessage = {
    action: 'read-page-image',
    image_url
  };

  return new Promise((Resolve, Reject) => {
    signal.addEventListener('abort', () => Reject(signal.reason), {
      once: true
    });
    AbortSignal.timeout(PAGE_IMAGE_REPLY_TIMEOUT_MS).addEventListener(
      'abort',
      () => Resolve(null),
      { once: true }
    );
    SendTabMessage(tab_id, message).then(Resolve, () => Resolve(null));
  });
}

export async function ReadImageThroughPage(input: {
  tab_id: number;
  image_url: string;
  signal: AbortSignal;
}): Promise<Blob | null> {
  const { tab_id, image_url, signal } = input;

  signal.throwIfAborted();

  const response = await RequestPageImage(tab_id, image_url, signal);

  return IsInlineImage(response)
    ? DecodeBase64ToBlob(response.image_base64, response.mime_type)
    : null;
}
