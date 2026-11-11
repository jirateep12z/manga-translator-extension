import type { PageReadingRecord } from '@/services/database';

/**
 * The most recently created of the readings stored under one image URL, or
 * undefined when there is none. A page read again from different bytes, or
 * read from a screen capture after its download failed, leaves an older
 * reading under the same URL, and the newest one holds the current regions.
 * `created_at` is an ISO 8601 UTC time, so string order is time order. A tie
 * keeps the earlier reading in the given order.
 */
export function SelectNewestReading(
  readings: readonly PageReadingRecord[]
): PageReadingRecord | undefined {
  return readings.reduce<PageReadingRecord | undefined>(
    (newest_reading, reading) =>
      newest_reading === undefined ||
      reading.created_at > newest_reading.created_at
        ? reading
        : newest_reading,
    undefined
  );
}
