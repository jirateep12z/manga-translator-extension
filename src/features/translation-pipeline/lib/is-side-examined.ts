import type { SeamSide } from '@/lib/stacked-images';
import type { PageReadingRecord } from '@/services/database';

const OPPOSITE_SIDE: Readonly<Record<SeamSide, SeamSide>> = {
  above: 'below',
  below: 'above'
};

function IsReadBeforeRun(
  neighbor_reading: Pick<PageReadingRecord, 'created_at'>,
  run_started_at_ms: number
): boolean {
  return Date.parse(neighbor_reading.created_at) < run_started_at_ms;
}

export function IsSideExamined(input: {
  side: SeamSide;
  is_retranslation: boolean;
  run_started_at_ms: number;
  neighbor_reading:
    Pick<PageReadingRecord, 'seam_outcomes' | 'created_at'> | undefined;
  is_neighbor_capture_reading: boolean;
}): boolean {
  const { neighbor_reading } = input;

  if (neighbor_reading === undefined) return true;

  if (
    neighbor_reading.seam_outcomes?.[OPPOSITE_SIDE[input.side]] !== undefined
  ) {
    return true;
  }

  return (
    input.is_retranslation &&
    !input.is_neighbor_capture_reading &&
    IsReadBeforeRun(neighbor_reading, input.run_started_at_ms)
  );
}
