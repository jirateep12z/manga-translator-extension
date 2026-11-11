import { SCROLLABLE_OVERFLOW_VALUES } from '../constants/page-scanner';

export type ScrollMetrics = {
  scroll_height_px: number;
  client_height_px: number;
};

export type ScrollContainerStyle = ScrollMetrics & { overflow_y: string };

export function IsScrollContainer(style: ScrollContainerStyle): boolean {
  return (
    SCROLLABLE_OVERFLOW_VALUES.has(style.overflow_y) &&
    style.scroll_height_px > style.client_height_px
  );
}
