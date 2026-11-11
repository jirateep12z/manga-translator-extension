import type { ControlPick } from '../types/next-chapter-control';

export function FormatPickStatus(pick: ControlPick | null): string {
  if (pick === null) return 'Not set';

  return pick.label === '' ? 'Picked (no text)' : `"${pick.label}"`;
}
