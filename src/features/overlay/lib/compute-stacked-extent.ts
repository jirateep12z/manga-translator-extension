import {
  FindStackedNeighbor,
  SEAM_MAX_GAP_CSS_PX,
  SEAM_MAX_OVERLAP_CSS_PX
} from '@/lib/stacked-images';
import type { DocumentRect, StackedExtent } from '../types/overlay';

type PageRectEntry = { page_id: string; rect: DocumentRect };

function ReadBottomPx(rect: DocumentRect): number {
  return rect.top_px + rect.height_px;
}

function FindFirstTopAtLeast(
  sorted_entries: readonly PageRectEntry[],
  min_top_px: number
): number {
  let low_index = 0;
  let high_index = sorted_entries.length;

  while (low_index < high_index) {
    const middle_index = Math.floor((low_index + high_index) / 2);

    if (sorted_entries[middle_index].rect.top_px < min_top_px) {
      low_index = middle_index + 1;
    } else {
      high_index = middle_index;
    }
  }

  return low_index;
}

function ListPagesStartingNearBottom(
  sorted_entries: readonly PageRectEntry[],
  entry: PageRectEntry
): PageRectEntry[] {
  const bottom_px = ReadBottomPx(entry.rect);
  const nearby_entries: PageRectEntry[] = [];

  for (
    let index = FindFirstTopAtLeast(
      sorted_entries,
      bottom_px - SEAM_MAX_OVERLAP_CSS_PX
    );
    index < sorted_entries.length &&
    sorted_entries[index].rect.top_px <= bottom_px + SEAM_MAX_GAP_CSS_PX;
    index++
  ) {
    if (sorted_entries[index].page_id !== entry.page_id) {
      nearby_entries.push(sorted_entries[index]);
    }
  }

  return nearby_entries;
}

function ComputeStackedExtent(
  page_rect: DocumentRect,
  candidate_rects: readonly DocumentRect[]
): StackedExtent {
  const candidates = candidate_rects.map(rect => ({ key: rect, rect }));
  const above_rect = FindStackedNeighbor(page_rect, candidates, 'above');
  const below_rect = FindStackedNeighbor(page_rect, candidates, 'below');

  return {
    top_px: above_rect ? above_rect.top_px - page_rect.top_px : 0,
    bottom_px: below_rect
      ? ReadBottomPx(below_rect) - page_rect.top_px
      : page_rect.height_px
  };
}

export function ComputeStackedExtents(
  page_rects: ReadonlyMap<string, DocumentRect>
): Map<string, StackedExtent> {
  const sorted_entries = [...page_rects]
    .map(([page_id, rect]) => ({ page_id, rect }))
    .sort((first, second) => first.rect.top_px - second.rect.top_px);
  const pages_below = new Map(
    sorted_entries.map(entry => [
      entry.page_id,
      ListPagesStartingNearBottom(sorted_entries, entry)
    ])
  );
  const pages_above = new Map<string, PageRectEntry[]>();

  for (const entry of sorted_entries) {
    for (const below_entry of pages_below.get(entry.page_id) ?? []) {
      const above_entries = pages_above.get(below_entry.page_id) ?? [];

      above_entries.push(entry);
      pages_above.set(below_entry.page_id, above_entries);
    }
  }

  return new Map(
    sorted_entries.map(entry => [
      entry.page_id,
      ComputeStackedExtent(
        entry.rect,
        [
          ...(pages_above.get(entry.page_id) ?? []),
          ...(pages_below.get(entry.page_id) ?? [])
        ].map(nearby_entry => nearby_entry.rect)
      )
    ])
  );
}
