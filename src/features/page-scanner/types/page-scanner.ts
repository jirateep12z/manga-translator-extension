import type { ContentRect } from '@/lib/content-rect';

export type ImageSnapshot = {
  element_id: string;
  current_src: string;
  src_attribute: string;
  lazy_attribute_values: string[];
  is_loaded: boolean;
  natural_width_px: number;
  natural_height_px: number;
  attribute_width_px: number | null;
  attribute_height_px: number | null;
  rendered_width_px: number;
  rendered_height_px: number;
  document_order: number;
  is_in_excluded_ancestor: boolean;
};

export type SelectedImage = {
  element_id: string;
  effective_source: string;
};

export type ImageSelection = {
  images: SelectedImage[];
  pending_element_ids: string[];
};

export type StackedNeighborIds = { above: string | null; below: string | null };

export type ScannedPage = {
  page_id: string;
  effective_source: string;
  document_order: number;
  is_referrer_hidden: boolean;
  stacked_neighbor_ids: StackedNeighborIds;
};

export type LayoutBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type LayoutElement = {
  readonly tagName: string;
  readonly classList: ArrayLike<string>;
  readonly parentElement: LayoutElement | null;
  readonly children: ArrayLike<LayoutElement>;
  readonly isConnected: boolean;
  getBoundingClientRect: () => LayoutBox;
};

export type RegistryImage = SelectedImage & {
  element: LayoutElement;
  content_rect: ContentRect | null;
  is_referrer_hidden: boolean;
};

export type RegistryPage = {
  page_id: string;
  effective_source: string;
  is_referrer_hidden: boolean;
  stacked_neighbor_ids: StackedNeighborIds;
  element: LayoutElement | null;
  element_id: string | null;
  slot: LayoutElement | null;
  unplaced_ancestors: readonly LayoutElement[];
  top_offset_px: number | null;
  width_px: number;
  height_px: number;
  has_final_box: boolean;
};

export type PageRegistry = {
  pages: readonly RegistryPage[];
  page_list: LayoutElement | null;
  previous_chapter_sources: ReadonlySet<string>;
  shared_sources: ReadonlySet<string>;
  page_ids_by_source: ReadonlyMap<string, string>;
};

export type VerticalSpan = { top_px: number; bottom_px: number };

export type PageSpan = VerticalSpan & {
  page_id: string;
  is_attached: boolean;
  has_final_box: boolean;
};

export type SurveyLayout = {
  page_list_span: VerticalSpan | null;
  page_spans: PageSpan[];
  empty_slot_spans: VerticalSpan[];
};

export type SurveyResult = {
  is_complete: boolean;
  has_uncovered_stops: boolean;
  is_paged_reader: boolean;
};
