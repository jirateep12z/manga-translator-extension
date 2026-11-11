import {
  NO_REFERRER_POLICY,
  type PageScanner,
  type ScannedPage
} from '@/features/page-scanner';
import { ReadFinalImageContentRect } from '@/lib/content-rect';
import { FindStackedNeighbor, type SeamSide } from '@/lib/stacked-images';
import { ReadSeamNeighbor } from '../lib/read-seam-neighbor';
import type {
  ImageSource,
  SeamNeighbor,
  SeamNeighbors
} from '../types/port-messages';

type PlacedPage = { page: ScannedPage; element: HTMLImageElement };

type SeamScanner = Pick<PageScanner, 'GetElement' | 'GetPages'>;

type SideReader = (side: SeamSide) => SeamNeighbor | null;

function CreateLiveReader(scanner: SeamScanner, page_id: string): SideReader {
  const page_element = scanner.GetElement(page_id);
  const page_rect = page_element
    ? ReadFinalImageContentRect(page_element)
    : null;

  if (page_rect === null) return () => null;

  const candidates = scanner.GetPages().flatMap(page => {
    const element =
      page.page_id === page_id ? null : scanner.GetElement(page.page_id);
    const rect = element ? ReadFinalImageContentRect(element) : null;

    if (!element || rect === null) return [];

    const key: PlacedPage = { page, element };

    return [{ key, rect }];
  });

  return side => {
    const neighbor = FindStackedNeighbor(page_rect, candidates, side);

    return neighbor
      ? ReadSeamNeighbor({
          image_url: neighbor.page.effective_source,
          is_referrer_hidden:
            neighbor.element.referrerPolicy === NO_REFERRER_POLICY
        })
      : null;
  };
}

function CreateRecordedReader(
  scanner: SeamScanner,
  page_id: string
): SideReader {
  const pages = scanner.GetPages();
  const neighbor_ids = pages.find(
    page => page.page_id === page_id
  )?.stacked_neighbor_ids;

  return side => {
    const neighbor = pages.find(page => page.page_id === neighbor_ids?.[side]);

    return neighbor
      ? ReadSeamNeighbor({
          image_url: neighbor.effective_source,
          is_referrer_hidden: neighbor.is_referrer_hidden
        })
      : null;
  };
}

export function ReadSeamNeighbors(input: {
  scanner: SeamScanner;
  page_id: string;
  image_source: ImageSource;
}): SeamNeighbors {
  const { scanner, page_id, image_source } = input;

  if (image_source.type !== 'url') return { above: null, below: null };

  const ReadLiveSide = CreateLiveReader(scanner, page_id);
  const ReadRecordedSide = CreateRecordedReader(scanner, page_id);

  return {
    above: ReadLiveSide('above') ?? ReadRecordedSide('above'),
    below: ReadLiveSide('below') ?? ReadRecordedSide('below')
  };
}
