import type { TurnPageRefusal } from '@/features/chapter-preload';
import type { FoundControl } from '@/features/next-chapter-control';

export type PageTurnPlan =
  | { kind: 'click'; element: HTMLElement }
  | { kind: 'press-key' }
  | { kind: 'refuse'; outcome: TurnPageRefusal };

export function ResolvePageTurn(input: {
  found_control: FoundControl | null;
  is_paged_reader: boolean;
}): PageTurnPlan {
  const { found_control, is_paged_reader } = input;

  if (found_control?.element) {
    return { kind: 'click', element: found_control.element };
  }

  if (found_control?.is_unusable) {
    return { kind: 'refuse', outcome: 'not-found' };
  }

  if (is_paged_reader) return { kind: 'press-key' };

  return {
    kind: 'refuse',
    outcome: found_control === null ? 'not-picked' : 'not-found'
  };
}
