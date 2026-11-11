import type { SeamStrip } from '@/features/ocr-reader';
import { AppError } from '@/lib/app-error';

const CANCELED_MESSAGE = 'The seam strip read was canceled.';

type CacheEntry<TResult> = {
  promise: Promise<TResult>;
  created_at_ms: number;
};

export type SeamStripCache<TResult> = {
  Read: (input: {
    key: string;
    signal: AbortSignal;
    ReadStrip: () => Promise<TResult>;
  }) => Promise<{ result: TResult; is_reused: boolean }>;
};

function WaitWithSignal<TResult>(
  promise: Promise<TResult>,
  signal: AbortSignal
): Promise<TResult> {
  if (signal.aborted) {
    return Promise.reject(new AppError('CANCELED', CANCELED_MESSAGE));
  }

  return new Promise<TResult>((resolve, reject) => {
    const HandleAbort = () =>
      reject(new AppError('CANCELED', CANCELED_MESSAGE));

    signal.addEventListener('abort', HandleAbort, { once: true });
    promise
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', HandleAbort));
  });
}

export function CreateSeamStripKey(input: {
  upper_image_url: string;
  lower_image_url: string;
  strip: SeamStrip;
}): string {
  return JSON.stringify([
    input.upper_image_url,
    input.lower_image_url,
    input.strip.width_px,
    input.strip.upper_band_px,
    input.strip.lower_band_source_px,
    input.strip.lower_band_px
  ]);
}

export function CreateSeamStripCache<TResult>(options: {
  max_entries: number;
  ttl_ms: number;
  ReadNowMs: () => number;
}): SeamStripCache<TResult> {
  if (!Number.isInteger(options.max_entries) || options.max_entries < 1) {
    throw new RangeError('max_entries must be a positive integer.');
  }

  if (!Number.isFinite(options.ttl_ms) || options.ttl_ms <= 0) {
    throw new RangeError('ttl_ms must be a positive finite number.');
  }

  const entries = new Map<string, CacheEntry<TResult>>();

  function ReadLiveEntry(key: string): CacheEntry<TResult> | null {
    const entry = entries.get(key);

    if (!entry) return null;
    if (options.ReadNowMs() - entry.created_at_ms < options.ttl_ms) {
      return entry;
    }

    entries.delete(key);

    return null;
  }

  function StoreEntry(key: string, entry: CacheEntry<TResult>): void {
    entries.delete(key);
    entries.set(key, entry);

    for (const oldest_key of entries.keys()) {
      if (entries.size <= options.max_entries) break;

      entries.delete(oldest_key);
    }
  }

  function StartRead(
    key: string,
    ReadStrip: () => Promise<TResult>
  ): Promise<TResult> {
    const promise = ReadStrip();
    const entry: CacheEntry<TResult> = {
      promise,
      created_at_ms: options.ReadNowMs()
    };

    StoreEntry(key, entry);
    promise.catch(() => {
      if (entries.get(key) === entry) entries.delete(key);
    });

    return promise;
  }

  return {
    Read: async input => {
      for (
        let entry = ReadLiveEntry(input.key);
        entry !== null;
        entry = ReadLiveEntry(input.key)
      ) {
        try {
          return {
            result: await WaitWithSignal(entry.promise, input.signal),
            is_reused: true
          };
        } catch (error) {
          if (input.signal.aborted) throw error;
        }
      }

      return {
        result: await StartRead(input.key, input.ReadStrip),
        is_reused: false
      };
    }
  };
}
