import {
  PRELOAD_MAX_SCROLL_STOPS,
  PRELOAD_SCROLL_STEP_RATIO,
  SCROLLABLE_OVERFLOW_VALUES
} from '../constants/page-scanner';

export type ScrollMetrics = {
  scroll_height_px: number;
  client_height_px: number;
};

export type ScrollContainerStyle = ScrollMetrics & { overflow_y: string };

export function PlanPreloadScrollStops(
  metrics: ScrollMetrics,
  start_scroll_top_px = 0,
  max_stop_count = PRELOAD_MAX_SCROLL_STOPS
): number[] {
  const { scroll_height_px, client_height_px } = metrics;

  if (!Number.isFinite(scroll_height_px) || !Number.isFinite(client_height_px))
    return [];

  if (
    client_height_px <= 0 ||
    scroll_height_px <= client_height_px ||
    max_stop_count <= 0
  ) {
    return [];
  }

  const max_scroll_top_px = scroll_height_px - client_height_px;

  if (max_scroll_top_px <= start_scroll_top_px) return [];

  const step_px = Math.max(
    1,
    Math.floor(client_height_px * PRELOAD_SCROLL_STEP_RATIO)
  );
  const first_scroll_top_px =
    start_scroll_top_px > 0 ? start_scroll_top_px + step_px : 0;
  const stops: number[] = [];

  for (
    let scroll_top_px = first_scroll_top_px;
    scroll_top_px < max_scroll_top_px && stops.length < max_stop_count;
    scroll_top_px += step_px
  ) {
    stops.push(scroll_top_px);
  }

  if (stops.length < max_stop_count) stops.push(max_scroll_top_px);

  return stops;
}

export function IsScrollContainer(style: ScrollContainerStyle): boolean {
  return (
    SCROLLABLE_OVERFLOW_VALUES.has(style.overflow_y) &&
    style.scroll_height_px > style.client_height_px
  );
}
