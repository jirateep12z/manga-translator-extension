export type ContentRect = {
  left_px: number;
  top_px: number;
  width_px: number;
  height_px: number;
};

export function ToContentRect(
  border_box: { left: number; top: number; width: number; height: number },
  insets: { top: number; right: number; bottom: number; left: number },
  scroll: { x: number; y: number }
): ContentRect {
  return {
    left_px: border_box.left + insets.left + scroll.x,
    top_px: border_box.top + insets.top + scroll.y,
    width_px: border_box.width - insets.left - insets.right,
    height_px: border_box.height - insets.top - insets.bottom
  };
}

export function ReadImageContentRect(element: HTMLImageElement): ContentRect {
  const style = getComputedStyle(element);

  return ToContentRect(
    element.getBoundingClientRect(),
    {
      top: element.clientTop + (Number.parseFloat(style.paddingTop) || 0),
      right:
        element.offsetWidth -
        element.clientWidth -
        element.clientLeft +
        (Number.parseFloat(style.paddingRight) || 0),
      bottom:
        element.offsetHeight -
        element.clientHeight -
        element.clientTop +
        (Number.parseFloat(style.paddingBottom) || 0),
      left: element.clientLeft + (Number.parseFloat(style.paddingLeft) || 0)
    },
    { x: scrollX, y: scrollY }
  );
}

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

export function ReadFinalImageContentRect(
  element: HTMLImageElement
): ContentRect | null {
  if (!IsImageLoaded(element) && !HasDeclaredSize(element)) return null;

  const rect = ReadImageContentRect(element);

  return rect.width_px > 0 && rect.height_px > 0 ? rect : null;
}
