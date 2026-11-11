export function WaitMs(
  duration_ms: number,
  signal: AbortSignal
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);

      return;
    }

    const HandleAbort = () => {
      clearTimeout(timer_id);
      reject(signal.reason);
    };
    const timer_id = setTimeout(() => {
      signal.removeEventListener('abort', HandleAbort);
      resolve();
    }, duration_ms);

    signal.addEventListener('abort', HandleAbort, { once: true });
  });
}
