import { FindStackedNeighbor, type SeamSide } from '@/lib/stacked-images';
import {
  MAX_COLUMN_CENTER_OFFSET_RATIO,
  MAX_TRACKED_PAGE_SOURCES,
  MIN_LARGER_PAGE_RATIO,
  MIN_PAGE_LIST_IMAGES,
  MIN_SHARED_IMAGE_COUNT
} from '../constants/page-scanner';
import type {
  LayoutElement,
  PageRegistry,
  RegistryImage,
  RegistryPage,
  StackedNeighborIds
} from '../types/page-scanner';
import { ClassifyImageSource } from './image-source';
import {
  FindCommonAncestor,
  FindPageList,
  FindSlot,
  IsInside,
  IsSimilarElement,
  ListAncestors
} from './page-layout';

export type RegistryDependencies = {
  CreatePageId: () => string;
  IsBefore: (left: LayoutElement, right: LayoutElement) => boolean;
};

type PlacedImage = RegistryImage & {
  slot: LayoutElement | null;
  unplaced_ancestors: readonly LayoutElement[];
  top_offset_px: number | null;
  width_px: number;
  height_px: number;
};

type AttachedPage = { page: RegistryPage; image: PlacedImage };

type PageSize = { width_px: number; height_px: number };

type PageListChoice = {
  page_list: LayoutElement | null;
  is_wrong_list_replaced: boolean;
};

export const EMPTY_PAGE_REGISTRY: PageRegistry = {
  pages: [],
  page_list: null,
  previous_chapter_sources: new Set(),
  shared_sources: new Set(),
  page_ids_by_source: new Map()
};

const NO_STACKED_NEIGHBORS: StackedNeighborIds = { above: null, below: null };

function IsRememberable(source: string): boolean {
  return ClassifyImageSource(source) === 'url';
}

function CollectSharedSources(
  images: readonly RegistryImage[],
  known_shared_sources: ReadonlySet<string>
): ReadonlySet<string> {
  const image_counts = new Map<string, number>();

  for (const { effective_source } of images) {
    image_counts.set(
      effective_source,
      (image_counts.get(effective_source) ?? 0) + 1
    );
  }

  return new Set([
    ...known_shared_sources,
    ...[...image_counts].flatMap(([source, image_count]) =>
      image_count >= MIN_SHARED_IMAGE_COUNT ? [source] : []
    )
  ]);
}

function ListElements(images: readonly RegistryImage[]): LayoutElement[] {
  return images.map(image => image.element);
}

function ReadCenterPx(image: RegistryImage): number {
  const { left, width } = image.element.getBoundingClientRect();

  return left + width / 2;
}

function ListColumnImages(
  outside_images: readonly RegistryImage[],
  inside_images: readonly RegistryImage[]
): RegistryImage[] {
  if (inside_images.length === 0) return [];

  const centers_px = inside_images
    .map(ReadCenterPx)
    .sort((left, right) => left - right);
  const column_center_px = centers_px[Math.floor(centers_px.length / 2)];
  const widest_page_px = Math.max(
    ...inside_images.map(image => image.element.getBoundingClientRect().width)
  );

  return outside_images.filter(
    image =>
      Math.abs(ReadCenterPx(image) - column_center_px) <=
      MAX_COLUMN_CENTER_OFFSET_RATIO * widest_page_px
  );
}

function IsPageGroup(image: RegistryImage, page_list: LayoutElement): boolean {
  const slot_parent = FindSlot(image.element, page_list)?.parentElement;

  return !!slot_parent && IsSimilarElement(slot_parent, page_list);
}

function ProposePageList(
  registry: PageRegistry,
  images: readonly RegistryImage[]
): PageListChoice {
  const { page_list, pages } = registry;

  if (page_list === null || !page_list.isConnected) {
    return {
      page_list: FindPageList(ListElements(images)),
      is_wrong_list_replaced: false
    };
  }

  const inside_images = images.filter(image =>
    IsInside(image.element, page_list)
  );
  const outside_images = images.filter(
    image => !IsInside(image.element, page_list)
  );
  const column_images = ListColumnImages(outside_images, inside_images);

  if (
    column_images.length >= MIN_PAGE_LIST_IMAGES ||
    column_images.some(image => IsPageGroup(image, page_list))
  ) {
    return {
      page_list:
        FindCommonAncestor([page_list, ...ListElements(column_images)]) ??
        page_list,
      is_wrong_list_replaced: false
    };
  }

  return outside_images.length - column_images.length > pages.length
    ? {
        page_list: FindPageList(ListElements(images)),
        is_wrong_list_replaced: true
      }
    : { page_list, is_wrong_list_replaced: false };
}

function IsLastSeenOutside(
  page: RegistryPage,
  page_list: LayoutElement
): boolean {
  const last_place = page.unplaced_ancestors.find(
    ancestor => ancestor.isConnected
  );

  return last_place !== undefined && !IsInside(last_place, page_list);
}

function ReadImageSize(image: RegistryImage): PageSize {
  const { width, height } = image.element.getBoundingClientRect();

  return { width_px: width, height_px: height };
}

function HasLargerPageOutside(
  registry: PageRegistry,
  images: readonly RegistryImage[],
  page_list: LayoutElement
): boolean {
  const inside_sizes: PageSize[] = [
    ...images
      .filter(image => IsInside(image.element, page_list))
      .map(ReadImageSize),
    ...registry.pages.filter(
      page => page.slot !== null && IsInside(page.slot, page_list)
    )
  ];
  const outside_sizes: PageSize[] = [
    ...images
      .filter(image => !IsInside(image.element, page_list))
      .map(ReadImageSize),
    ...registry.pages.filter(page => IsLastSeenOutside(page, page_list))
  ];
  const widest_px = Math.max(0, ...inside_sizes.map(size => size.width_px));
  const tallest_px = Math.max(0, ...inside_sizes.map(size => size.height_px));

  return (
    widest_px > 0 &&
    tallest_px > 0 &&
    outside_sizes.some(
      size =>
        size.width_px >= MIN_LARGER_PAGE_RATIO * widest_px &&
        size.height_px >= MIN_LARGER_PAGE_RATIO * tallest_px
    )
  );
}

function ChoosePageList(
  registry: PageRegistry,
  images: readonly RegistryImage[]
): PageListChoice {
  const choice = ProposePageList(registry, images);

  return choice.page_list !== null &&
    HasLargerPageOutside(registry, images, choice.page_list)
    ? { page_list: null, is_wrong_list_replaced: false }
    : choice;
}

function PlaceImage(
  image: RegistryImage,
  page_list: LayoutElement | null
): PlacedImage {
  const { top, width, height } = image.element.getBoundingClientRect();

  return {
    ...image,
    slot: page_list === null ? null : FindSlot(image.element, page_list),
    unplaced_ancestors: page_list === null ? ListAncestors(image.element) : [],
    top_offset_px:
      page_list === null ? null : top - page_list.getBoundingClientRect().top,
    width_px: width,
    height_px: height
  };
}

function AreSlotsStacked(images: readonly PlacedImage[]): boolean {
  const slotted_images = images.filter(image => image.slot !== null);

  return (
    slotted_images.length > 1 &&
    slotted_images.every((image, index) => {
      const previous_image = slotted_images[index - 1];

      return (
        previous_image === undefined ||
        (image.top_offset_px ?? 0) >=
          (previous_image.top_offset_px ?? 0) + previous_image.height_px / 2
      );
    })
  );
}

function FindReplacedPage(
  pages: readonly RegistryPage[],
  image: PlacedImage,
  attached_sources: ReadonlySet<string>
): RegistryPage | null {
  const slot_pages =
    image.slot === null ? [] : pages.filter(page => page.slot === image.slot);
  const [replaced_page] = slot_pages;

  return slot_pages.length === 1 &&
    IsRememberable(replaced_page.effective_source) &&
    !attached_sources.has(replaced_page.effective_source) &&
    replaced_page.top_offset_px !== null &&
    image.top_offset_px !== null &&
    Math.abs(image.top_offset_px - replaced_page.top_offset_px) <
      replaced_page.height_px / 2
    ? replaced_page
    : null;
}

function FindInsertIndexBySlot(
  pages: readonly RegistryPage[],
  slot: LayoutElement,
  IsBefore: RegistryDependencies['IsBefore']
): number | null {
  const ordered_slots = pages.flatMap((page, index) =>
    page.slot !== null && page.slot !== slot && page.slot.isConnected
      ? [{ index, known_slot: page.slot }]
      : []
  );
  const last_slot = ordered_slots.at(-1);

  if (last_slot === undefined) return null;

  return (
    ordered_slots.find(({ known_slot }) => IsBefore(slot, known_slot))?.index ??
    last_slot.index + 1
  );
}

function FindInsertIndex(
  pages: readonly RegistryPage[],
  image: PlacedImage,
  previous_page_id: string | null,
  FindNextPageId: () => string | null,
  IsBefore: RegistryDependencies['IsBefore']
): number {
  const { slot, top_offset_px } = image;
  const slot_index =
    slot === null ? null : FindInsertIndexBySlot(pages, slot, IsBefore);

  if (slot_index !== null) return slot_index;

  if (previous_page_id !== null) {
    return pages.findIndex(page => page.page_id === previous_page_id) + 1;
  }

  const next_page_id = FindNextPageId();

  if (next_page_id !== null) {
    return pages.findIndex(page => page.page_id === next_page_id);
  }

  const lower_index =
    top_offset_px === null
      ? -1
      : pages.findIndex(
          page =>
            page.top_offset_px !== null && page.top_offset_px > top_offset_px
        );

  return lower_index === -1 ? pages.length : lower_index;
}

function ReadStackedNeighborIds(
  attached_pages: readonly AttachedPage[],
  index: number
): StackedNeighborIds {
  const { page, image } = attached_pages[index];
  const { content_rect } = image;

  if (content_rect === null) return page.stacked_neighbor_ids;

  const candidates = [
    attached_pages[index - 1],
    attached_pages[index + 1]
  ].flatMap(neighbor =>
    neighbor?.image.content_rect
      ? [{ key: neighbor.page.page_id, rect: neighbor.image.content_rect }]
      : []
  );
  const ReadSide = (side: SeamSide): string | null =>
    FindStackedNeighbor(content_rect, candidates, side) ??
    page.stacked_neighbor_ids[side];

  return { above: ReadSide('above'), below: ReadSide('below') };
}

function LimitPageIds(
  page_ids_by_source: ReadonlyMap<string, string>
): ReadonlyMap<string, string> {
  return new Map([...page_ids_by_source].slice(-MAX_TRACKED_PAGE_SOURCES));
}

function ListKnownPages(
  registry: PageRegistry,
  choice: PageListChoice,
  excluded_sources: ReadonlySet<string>
): RegistryPage[] {
  const { page_list, is_wrong_list_replaced } = choice;
  const previous_list = registry.page_list;
  const offset_shift_px =
    previous_list !== null &&
    previous_list.isConnected &&
    page_list !== null &&
    page_list !== previous_list
      ? previous_list.getBoundingClientRect().top -
        page_list.getBoundingClientRect().top
      : 0;

  return registry.pages
    .filter(
      page =>
        !excluded_sources.has(page.effective_source) &&
        (page_list === null || !IsLastSeenOutside(page, page_list)) &&
        (!is_wrong_list_replaced ||
          (page_list !== null &&
            page.slot !== null &&
            page.slot.isConnected &&
            IsInside(page.slot, page_list)))
    )
    .map(page => ({
      ...page,
      element: null,
      element_id: null,
      top_offset_px:
        page.top_offset_px === null
          ? null
          : page.top_offset_px + offset_shift_px
    }));
}

function RecordStackedNeighbors(
  pages: readonly RegistryPage[],
  image_by_page_id: ReadonlyMap<string, PlacedImage>
): RegistryPage[] {
  const attached_pages = pages.flatMap((page): AttachedPage[] => {
    const image = image_by_page_id.get(page.page_id);

    return image ? [{ page, image }] : [];
  });
  const neighbor_ids_by_page_id = new Map(
    attached_pages.map(({ page }, index) => [
      page.page_id,
      ReadStackedNeighborIds(attached_pages, index)
    ])
  );

  return pages.map(page => ({
    ...page,
    stacked_neighbor_ids:
      neighbor_ids_by_page_id.get(page.page_id) ?? page.stacked_neighbor_ids
  }));
}

export function MergeScan(
  registry: PageRegistry,
  scanned_images: readonly RegistryImage[],
  dependencies: RegistryDependencies
): PageRegistry {
  const shared_sources = CollectSharedSources(
    scanned_images,
    registry.shared_sources
  );
  const images = scanned_images.filter(
    ({ effective_source }) =>
      !registry.previous_chapter_sources.has(effective_source) &&
      !shared_sources.has(effective_source)
  );
  const choice = ChoosePageList(registry, images);
  const { page_list } = choice;
  const placed_images = images
    .filter(image => page_list === null || IsInside(image.element, page_list))
    .map(image => PlaceImage(image, page_list));
  const attached_sources = new Set(
    placed_images.map(image => image.effective_source)
  );
  const excluded_sources = new Set([
    ...shared_sources,
    ...images
      .map(image => image.effective_source)
      .filter(source => !attached_sources.has(source))
  ]);
  const can_replace_sources = AreSlotsStacked(placed_images);
  const page_ids_by_source = new Map(registry.page_ids_by_source);
  const pages = ListKnownPages(registry, choice, excluded_sources);
  const image_by_page_id = new Map<string, PlacedImage>();

  const FindFreePage = (image: PlacedImage): RegistryPage | null => {
    const free_pages = pages.filter(
      page =>
        page.effective_source === image.effective_source &&
        !image_by_page_id.has(page.page_id)
    );

    return (
      free_pages.find(page => page.slot === image.slot) ?? free_pages[0] ?? null
    );
  };

  const CreateFreePageId = (source: string): string => {
    const known_page_id = page_ids_by_source.get(source);

    return known_page_id !== undefined &&
      !pages.some(page => page.page_id === known_page_id)
      ? known_page_id
      : dependencies.CreatePageId();
  };

  let previous_page_id: string | null = null;

  for (const [index, image] of placed_images.entries()) {
    const known_page: RegistryPage | null =
      FindFreePage(image) ??
      (can_replace_sources
        ? FindReplacedPage(pages, image, attached_sources)
        : null);

    if (known_page === null && pages.length >= MAX_TRACKED_PAGE_SOURCES) {
      continue;
    }

    const page: RegistryPage = {
      page_id: known_page?.page_id ?? CreateFreePageId(image.effective_source),
      effective_source: image.effective_source,
      is_referrer_hidden: image.is_referrer_hidden,
      stacked_neighbor_ids:
        known_page?.stacked_neighbor_ids ?? NO_STACKED_NEIGHBORS,
      element: image.element,
      element_id: image.element_id,
      slot: image.slot,
      unplaced_ancestors: image.unplaced_ancestors,
      top_offset_px: image.top_offset_px,
      width_px: image.width_px,
      height_px: image.height_px,
      has_final_box: image.content_rect !== null
    };

    if (known_page === null) {
      const FindNextPageId = (): string | null =>
        placed_images
          .slice(index + 1)
          .map(FindFreePage)
          .find(next_page => next_page !== null)?.page_id ?? null;

      pages.splice(
        FindInsertIndex(
          pages,
          image,
          previous_page_id,
          FindNextPageId,
          dependencies.IsBefore
        ),
        0,
        page
      );
    } else {
      pages[pages.indexOf(known_page)] = page;
    }

    image_by_page_id.set(page.page_id, image);
    page_ids_by_source.set(image.effective_source, page.page_id);
    previous_page_id = page.page_id;
  }

  return {
    pages: RecordStackedNeighbors(pages, image_by_page_id).filter(
      page => page.element !== null || IsRememberable(page.effective_source)
    ),
    page_list,
    previous_chapter_sources: registry.previous_chapter_sources,
    shared_sources,
    page_ids_by_source: LimitPageIds(page_ids_by_source)
  };
}

export function StartNextChapter(registry: PageRegistry): PageRegistry {
  return {
    ...EMPTY_PAGE_REGISTRY,
    previous_chapter_sources: new Set([
      ...registry.previous_chapter_sources,
      ...registry.pages.map(page => page.effective_source)
    ]),
    page_ids_by_source: registry.page_ids_by_source
  };
}

export function ForgetPages(registry: PageRegistry): PageRegistry {
  return { ...registry, pages: [], page_list: null };
}

export function ForgetPreviousChapter(registry: PageRegistry): PageRegistry {
  return { ...registry, previous_chapter_sources: new Set() };
}
