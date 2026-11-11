export type NextPagePickLookup =
  { is_read: true; picked_at_ms: number | null } | { is_read: false };

export type UnturnedWriteSkipReason =
  'next-page-picked' | 'pick-read-failed' | 'paged-reader';

export function HasNextPagePick(lookup: NextPagePickLookup): boolean {
  return lookup.is_read && lookup.picked_at_ms !== null;
}

export function ReadUnturnedWriteSkipReason(
  lookup: NextPagePickLookup,
  is_paged_reader = false
): UnturnedWriteSkipReason | null {
  if (!lookup.is_read) return 'pick-read-failed';

  if (lookup.picked_at_ms !== null) return 'next-page-picked';

  return is_paged_reader ? 'paged-reader' : null;
}

export function IsCountRecordedBeforePick(
  lookup: NextPagePickLookup,
  recorded_at_ms: number | null
): boolean {
  return (
    lookup.is_read &&
    lookup.picked_at_ms !== null &&
    recorded_at_ms !== null &&
    recorded_at_ms < lookup.picked_at_ms
  );
}
