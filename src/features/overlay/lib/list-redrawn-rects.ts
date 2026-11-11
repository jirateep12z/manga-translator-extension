import type { DocumentRect, RedrawnRegionPlan } from '../types/overlay';

export function ListRedrawnRects(plan: RedrawnRegionPlan): DocumentRect[] {
  return plan.patch === null
    ? [plan.text.rect]
    : [plan.text.rect, plan.patch.rect];
}
