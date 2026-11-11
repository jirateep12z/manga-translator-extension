import type { FoundControl } from '@/features/next-chapter-control';

export function WaitForPickedControl(input: {
  FindControl: () => FoundControl;
  ObserveChanges: (OnChange: () => void) => () => void;
  timeout_ms: number;
  signal: AbortSignal;
}): Promise<FoundControl> {
  const { FindControl, ObserveChanges, timeout_ms, signal } = input;
  const first_control = FindControl();

  if (first_control.element !== null || signal.aborted) {
    return Promise.resolve(first_control);
  }

  return new Promise(resolve => {
    let last_control = first_control;
    const timer_id = setTimeout(Finish, timeout_ms);
    const StopObserving = ObserveChanges(HandleChange);

    signal.addEventListener('abort', Finish, { once: true });

    function HandleChange(): void {
      last_control = FindControl();

      if (last_control.element !== null) Finish();
    }

    function Finish(): void {
      clearTimeout(timer_id);
      StopObserving();
      signal.removeEventListener('abort', Finish);
      resolve(last_control);
    }
  });
}
