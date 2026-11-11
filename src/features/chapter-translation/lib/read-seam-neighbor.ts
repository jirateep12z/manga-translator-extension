import { IsRecord } from '@/lib/is-record';
import { ReadHttpUrl } from '@/lib/read-http-url';
import { MAX_SEAM_NEIGHBOR_URL_LENGTH } from '../constants/port';
import type { SeamNeighbor, SeamNeighbors } from '../types/port-messages';

export function ReadSeamNeighbor(value: unknown): SeamNeighbor | null {
  if (!IsRecord(value)) return null;

  const { image_url, is_referrer_hidden } = value;

  if (
    typeof image_url !== 'string' ||
    image_url.length > MAX_SEAM_NEIGHBOR_URL_LENGTH ||
    ReadHttpUrl(image_url) === null ||
    typeof is_referrer_hidden !== 'boolean'
  ) {
    return null;
  }

  return { image_url, is_referrer_hidden };
}

export function NormalizeSeamNeighbors(value: unknown): SeamNeighbors {
  if (!IsRecord(value)) return { above: null, below: null };

  return {
    above: ReadSeamNeighbor(value.above),
    below: ReadSeamNeighbor(value.below)
  };
}
