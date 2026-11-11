import type { PageScanner, ScannedPage } from '@/features/page-scanner';
import { ReadImageContentRect, type ContentRect } from '@/lib/content-rect';
import { FindStackedNeighbor, type SeamSide } from '@/lib/stacked-images';
import { ReadSeamNeighbor } from '../lib/read-seam-neighbor';
import type {
  ImageSource,
  SeamNeighbor,
  SeamNeighbors
} from '../types/port-messages';
import { NO_REFERRER_POLICY } from './image-source-reader.service';

type PlacedPage = { page: ScannedPage; element: HTMLImageElement };

function IsImageLoaded(element: HTMLImageElement): boolean {
  return (
    element.complete && element.naturalWidth > 0 && element.naturalHeight > 0
  );
}

function HasDeclaredSize(element: HTMLImageElement): boolean {
  return [element.getAttribute('width'), element.getAttribute('height')].every(
    attribute_value => Number(attribute_value) > 0
  );
}

function ReadFinalBox(element: HTMLImageElement): ContentRect | null {
  if (!IsImageLoaded(element) && !HasDeclaredSize(element)) return null;

  const rect = ReadImageContentRect(element);

  return rect.width_px > 0 && rect.height_px > 0 ? rect : null;
}

export function ReadSeamNeighbors(input: {
  scanner: PageScanner;
  page_id: string;
  image_source: ImageSource;
}): SeamNeighbors {
  const no_neighbors: SeamNeighbors = { above: null, below: null };

  if (input.image_source.type !== 'url') return no_neighbors;

  const page_element = input.scanner.GetElement(input.page_id);
  const page_rect = page_element ? ReadFinalBox(page_element) : null;

  if (page_rect === null) return no_neighbors;

  const candidates = input.scanner.GetPages().flatMap(page => {
    const element =
      page.page_id === input.page_id
        ? null
        : input.scanner.GetElement(page.page_id);
    const rect = element ? ReadFinalBox(element) : null;

    if (!element || rect === null) return [];

    const key: PlacedPage = { page, element };

    return [{ key, rect }];
  });

  const ReadSide = (side: SeamSide): SeamNeighbor | null => {
    const neighbor = FindStackedNeighbor(page_rect, candidates, side);

    if (!neighbor) return null;

    return ReadSeamNeighbor({
      image_url: neighbor.page.effective_source,
      is_referrer_hidden: neighbor.element.referrerPolicy === NO_REFERRER_POLICY
    });
  };

  return { above: ReadSide('above'), below: ReadSide('below') };
}
