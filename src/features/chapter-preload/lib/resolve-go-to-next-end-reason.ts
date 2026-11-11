import { IsRecord } from '@/lib/is-record';
import type { PreloadEndReason } from '../types/chapter-preload';

export function ResolveGoToNextEndReason(
  response: unknown
): PreloadEndReason | null {
  if (IsRecord(response) && response.accepted === true) return null;

  const reason = IsRecord(response) ? response.reason : undefined;

  if (reason === 'not-picked') return 'next-control-missing';
  if (reason === 'not-found') return 'next-control-not-found';

  return 'next-command-failed';
}
