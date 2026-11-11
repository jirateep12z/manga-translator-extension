import { ReadFinalImageContentRect } from '@/lib/content-rect';
import {
  EXCLUDED_ANCESTOR_SELECTOR,
  LAZY_SOURCE_ATTRIBUTES,
  NO_REFERRER_POLICY,
  PREVIOUS_CHAPTER_IMAGE_MS
} from '../constants/page-scanner';
import {
  EMPTY_PAGE_REGISTRY,
  ForgetPages,
  ForgetPreviousChapter,
  MergeScan,
  StartNextChapter
} from '../lib/page-registry';
import { ResolveRescanDelayMs } from '../lib/resolve-rescan-delay';
import { SelectMangaPages } from '../lib/select-manga-pages';
import { BuildSurveyLayout } from '../lib/survey-layout';
import type {
  ImageSnapshot,
  LayoutElement,
  PageRegistry,
  RegistryImage,
  RegistryPage,
  ScannedPage,
  SurveyLayout
} from '../types/page-scanner';

export type PageScanner = {
  Start: () => void;
  Stop: () => void;
  Rescan: () => void;
  Reset: () => void;
  Restart: () => void;
  WaitUntilReady: () => Promise<void>;
  ReadSurveyLayout: (viewport_top_px: number) => SurveyLayout;
  GetPages: () => readonly ScannedPage[];
  GetElement: (page_id: string) => HTMLImageElement | null;
  Subscribe: (OnChange: () => void) => () => void;
};

const OBSERVED_ATTRIBUTES = ['src', 'srcset', ...LAZY_SOURCE_ATTRIBUTES];

function ReadPositiveIntegerAttribute(
  image: HTMLImageElement,
  attribute_name: string
): number | null {
  const value = Number.parseInt(image.getAttribute(attribute_name) ?? '', 10);

  return Number.isFinite(value) && value > 0 ? value : null;
}

function ResolveLazyValue(
  image: HTMLImageElement,
  attribute_name: string,
  base_uri: string
): string {
  const value = image.getAttribute(attribute_name)?.trim();

  if (!value) return '';

  try {
    return new URL(value, base_uri).href;
  } catch {
    return '';
  }
}

function IsElementBefore(left: LayoutElement, right: LayoutElement): boolean {
  return (
    left instanceof Node &&
    right instanceof Node &&
    (left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING) !==
      0
  );
}

// The element id is part of the signature, so subscribers re-render when
// the reader swaps a page's element and overlays follow the new one.
function CreatePageSignature(page: RegistryPage): string {
  return [
    page.page_id,
    page.element_id,
    page.effective_source,
    page.is_referrer_hidden,
    page.stacked_neighbor_ids.above,
    page.stacked_neighbor_ids.below
  ].join('\n');
}

export function CreatePageScanner(
  document_ref: Document = document
): PageScanner {
  const element_ids = new WeakMap<HTMLImageElement, string>();
  const subscribers = new Set<() => void>();
  let element_counter = 0;
  let page_counter = 0;
  let registry: PageRegistry = EMPTY_PAGE_REGISTRY;
  let reset_timer_id: ReturnType<typeof setTimeout> | null = null;
  const ready_resolvers: (() => void)[] = [];
  let elements_by_id = new Map<string, HTMLImageElement>();
  let pages: readonly ScannedPage[] = [];
  let pages_signature = '';
  let observer: MutationObserver | null = null;
  let rescan_timer_id: ReturnType<typeof setTimeout> | null = null;
  let rescan_pending_since_ms: number | null = null;

  function ReadElementId(image: HTMLImageElement): string {
    const existing_id = element_ids.get(image);

    if (existing_id) return existing_id;

    element_counter++;

    const element_id = `element-${element_counter}`;

    element_ids.set(image, element_id);

    return element_id;
  }

  function CreateSnapshot(
    image: HTMLImageElement,
    document_order: number
  ): ImageSnapshot {
    const rect = image.getBoundingClientRect();

    return {
      element_id: ReadElementId(image),
      current_src: image.currentSrc,
      src_attribute: image.currentSrc
        ? ''
        : ResolveLazyValue(image, 'src', document_ref.baseURI),
      lazy_attribute_values: LAZY_SOURCE_ATTRIBUTES.map(attribute_name =>
        ResolveLazyValue(image, attribute_name, document_ref.baseURI)
      ),
      is_loaded: image.complete && image.naturalWidth > 0,
      natural_width_px: image.naturalWidth,
      natural_height_px: image.naturalHeight,
      attribute_width_px: ReadPositiveIntegerAttribute(image, 'width'),
      attribute_height_px: ReadPositiveIntegerAttribute(image, 'height'),
      rendered_width_px: rect.width,
      rendered_height_px: rect.height,
      document_order,
      is_in_excluded_ancestor:
        image.closest(EXCLUDED_ANCESTOR_SELECTOR) !== null
    };
  }

  function CreatePageId(): string {
    page_counter++;

    return `page-${page_counter}`;
  }

  function ReadRegistryImages(
    images_by_element_id: ReadonlyMap<string, HTMLImageElement>,
    snapshots: ImageSnapshot[]
  ): RegistryImage[] {
    return SelectMangaPages(snapshots).images.flatMap(selected_image => {
      const element = images_by_element_id.get(selected_image.element_id);

      return element
        ? [
            {
              ...selected_image,
              element,
              content_rect: ReadFinalImageContentRect(element),
              is_referrer_hidden: element.referrerPolicy === NO_REFERRER_POLICY
            }
          ]
        : [];
    });
  }

  function Rescan(): void {
    const images = Array.from(document_ref.querySelectorAll('img'));
    const snapshots = images.map(CreateSnapshot);
    const images_by_element_id = new Map(
      images.map((image, index) => [snapshots[index].element_id, image])
    );

    registry = MergeScan(
      registry,
      ReadRegistryImages(images_by_element_id, snapshots),
      { CreatePageId, IsBefore: IsElementBefore }
    );
    elements_by_id = new Map(
      registry.pages.flatMap(page => {
        const element =
          page.element_id === null
            ? undefined
            : images_by_element_id.get(page.element_id);

        return element ? [[page.page_id, element] as const] : [];
      })
    );

    const next_signature = registry.pages.map(CreatePageSignature).join('\n\n');

    if (next_signature === pages_signature) return;

    pages_signature = next_signature;
    pages = registry.pages.map((page, document_order) => ({
      page_id: page.page_id,
      effective_source: page.effective_source,
      document_order,
      is_referrer_hidden: page.is_referrer_hidden,
      stacked_neighbor_ids: page.stacked_neighbor_ids
    }));

    for (const OnChange of subscribers) OnChange();
  }

  function CancelResetTimer(): void {
    if (reset_timer_id !== null) clearTimeout(reset_timer_id);

    reset_timer_id = null;
  }

  function ResolveReadyWaiters(): void {
    for (const Resolve of ready_resolvers.splice(0)) Resolve();
  }

  function Reset(): void {
    CancelResetTimer();
    registry = StartNextChapter(registry);

    if (registry.previous_chapter_sources.size > 0) {
      reset_timer_id = setTimeout(() => {
        reset_timer_id = null;
        registry = ForgetPreviousChapter(registry);
        Rescan();
        ResolveReadyWaiters();
      }, PREVIOUS_CHAPTER_IMAGE_MS);
    }

    Rescan();
  }

  function Restart(): void {
    registry = ForgetPages(registry);
    Rescan();
  }

  function ScheduleRescan(): void {
    const now_ms = Date.now();

    if (rescan_timer_id !== null) clearTimeout(rescan_timer_id);

    rescan_pending_since_ms ??= now_ms;
    rescan_timer_id = setTimeout(
      () => {
        rescan_timer_id = null;
        rescan_pending_since_ms = null;
        Rescan();
      },
      ResolveRescanDelayMs(rescan_pending_since_ms, now_ms)
    );
  }

  function HandleLoad(event: Event): void {
    if (event.target instanceof HTMLImageElement) ScheduleRescan();
  }

  return {
    Start: () => {
      Rescan();
      observer?.disconnect();
      observer = new MutationObserver(ScheduleRescan);
      observer.observe(document_ref.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: OBSERVED_ATTRIBUTES
      });
      document_ref.addEventListener('load', HandleLoad, { capture: true });
    },
    Stop: () => {
      observer?.disconnect();
      observer = null;
      document_ref.removeEventListener('load', HandleLoad, { capture: true });

      if (rescan_timer_id !== null) {
        clearTimeout(rescan_timer_id);
        rescan_timer_id = null;
      }

      rescan_pending_since_ms = null;
      CancelResetTimer();
      registry = ForgetPreviousChapter(ForgetPages(registry));
      ResolveReadyWaiters();
    },
    Rescan,
    Reset,
    Restart,
    WaitUntilReady: () =>
      reset_timer_id === null
        ? Promise.resolve()
        : new Promise(resolve => ready_resolvers.push(resolve)),
    ReadSurveyLayout: viewport_top_px => {
      Rescan();

      return BuildSurveyLayout(registry, viewport_top_px);
    },
    GetPages: () => pages,
    GetElement: page_id => elements_by_id.get(page_id) ?? null,
    Subscribe: OnChange => {
      subscribers.add(OnChange);

      return () => subscribers.delete(OnChange);
    }
  };
}
