import type { ControlOffer } from '../types/next-chapter-control';

export function ResolveHighlightTarget(
  highlighted_offer: ControlOffer | null,
  offer: ControlOffer | null
): HTMLElement | null {
  return highlighted_offer === offer ? (offer?.element ?? null) : null;
}
