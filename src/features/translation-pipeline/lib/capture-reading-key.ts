import { CreateSha256Hex } from '@/lib/hash';
import type { PageReadingRecord } from '@/services/database';

const CAPTURE_KEY_PREFIX = 'capture:';

export function CreateCaptureReadingKey(image_url: string): Promise<string> {
  return CreateSha256Hex(`${CAPTURE_KEY_PREFIX}${image_url}`);
}

export async function IsCaptureReading(
  reading: Pick<PageReadingRecord, 'reading_key' | 'image_url'>
): Promise<boolean> {
  return (
    reading.reading_key === (await CreateCaptureReadingKey(reading.image_url))
  );
}
