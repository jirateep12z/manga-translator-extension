type PageBox = { left: number; top: number; width: number; height: number };

type Viewport = { width_px: number; height_px: number };

function IsInView(box: PageBox, viewport: Viewport): boolean {
  return (
    box.left < viewport.width_px &&
    box.left + box.width > 0 &&
    box.top < viewport.height_px &&
    box.top + box.height > 0
  );
}

export function ListPageMarks(
  attached_pages: readonly { page_id: string; box: PageBox }[],
  viewport: Viewport
): string[] {
  return attached_pages.map(
    ({ page_id, box }) =>
      `${page_id}:${IsInView(box, viewport) ? 'in-view' : 'attached'}`
  );
}
