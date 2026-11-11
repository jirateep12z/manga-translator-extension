let is_blur_supported: boolean | null = null;

export function ReadIsBlurSupported(): boolean {
  is_blur_supported ??=
    CSS.supports('backdrop-filter', 'blur(1px)') &&
    CSS.supports('mask-composite', 'intersect');

  return is_blur_supported;
}
