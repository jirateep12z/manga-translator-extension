import type { PageScanner } from '@/features/page-scanner';

export function WaitForStablePageCount(input: {
  scanner: Pick<PageScanner, 'GetPages' | 'Subscribe'>;
  stable_ms: number;
  signal: AbortSignal;
}): Promise<number | null> {
  const { scanner, stable_ms, signal } = input;

  return new Promise(resolve => {
    if (signal.aborted) {
      resolve(null);

      return;
    }

    let page_count = scanner.GetPages().length;
    let timer_id = setTimeout(HandleStable, stable_ms);
    const Unsubscribe = scanner.Subscribe(HandlePagesChange);

    signal.addEventListener('abort', HandleAbort, { once: true });

    function HandlePagesChange(): void {
      const next_page_count = scanner.GetPages().length;

      if (next_page_count === page_count) return;

      page_count = next_page_count;
      clearTimeout(timer_id);
      timer_id = setTimeout(HandleStable, stable_ms);
    }

    function CleanUp(): void {
      clearTimeout(timer_id);
      Unsubscribe();
      signal.removeEventListener('abort', HandleAbort);
    }

    function HandleStable(): void {
      CleanUp();
      resolve(page_count);
    }

    function HandleAbort(): void {
      CleanUp();
      resolve(null);
    }
  });
}
