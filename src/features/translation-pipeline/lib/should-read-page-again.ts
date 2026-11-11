import type { ImageReader } from '@/features/settings';
import type { PageReadingRecord } from '@/services/database';
import type { PageJob } from '../types/pipeline';
import { IsCaptureReading } from './capture-reading-key';

/**
 * A retranslation reads an OCR page again, so its regions follow the current
 * reading rules. A page read from a screen capture keeps its reading, because
 * its image could not be downloaded and capturing it again needs the page on
 * screen: that is a capture job, or a URL job whose stored reading a capture
 * made, since a retranslation starts every page as a URL job. The AI reader
 * keeps its reading, because reading again would call the AI provider.
 */
export async function ShouldReadPageAgain(
  job: Pick<PageJob, 'is_retranslation' | 'image_source'>,
  reader: ImageReader,
  stored_reading:
    Pick<PageReadingRecord, 'reading_key' | 'image_url'> | undefined
): Promise<boolean> {
  if (!job.is_retranslation || reader !== 'ocr') return false;

  if (job.image_source.type === 'capture') return false;

  return (
    stored_reading === undefined || !(await IsCaptureReading(stored_reading))
  );
}
