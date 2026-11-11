import {
  ArrayBufferToBase64,
  ClassifyImageSource,
  ParseDataUrl,
  type ScannedPage
} from '@/features/page-scanner';
import type { InlineImage } from '@/features/translation-pipeline/types/pipeline';
import { CreateCaptureRect } from '../lib/capture-geometry';
import type { ImageSource } from '../types/port-messages';
import { ReadImageElementAsPng } from './image-element-reader.service';

export async function ReadInlineImage(
  source: string,
  request_init?: RequestInit
): Promise<InlineImage | null> {
  try {
    if (/^data:/i.test(source)) return ParseDataUrl(source);

    const response = await fetch(source, request_init);

    if (!response.ok) return null;

    const blob = await response.blob();

    if (!blob.type.startsWith('image/')) return null;

    return {
      image_base64: ArrayBufferToBase64(await blob.arrayBuffer()),
      mime_type: blob.type
    };
  } catch {
    return null;
  }
}

export function CanReadPageImage(
  page: ScannedPage,
  image_element: HTMLImageElement | null
): boolean {
  return (
    image_element !== null ||
    ClassifyImageSource(page.effective_source) === 'url'
  );
}

export async function ResolveImageSource(input: {
  page: ScannedPage;
  image_element: HTMLImageElement | null;
  use_capture: boolean;
  device_pixel_ratio: number;
}): Promise<ImageSource | null> {
  const { page, image_element } = input;
  const { effective_source } = page;

  if (input.use_capture && image_element !== null) {
    return {
      type: 'capture',
      image_url: effective_source,
      rect_css_px: CreateCaptureRect(image_element.getBoundingClientRect()),
      device_pixel_ratio: input.device_pixel_ratio
    };
  }

  switch (ClassifyImageSource(effective_source)) {
    case 'url':
      return {
        type: 'url',
        image_url: effective_source,
        is_referrer_hidden: page.is_referrer_hidden
      };
    case 'inline': {
      const inline_image =
        (await ReadInlineImage(effective_source)) ??
        (image_element?.currentSrc === effective_source
          ? await ReadImageElementAsPng(image_element)
          : null);

      return inline_image ? { type: 'inline', ...inline_image } : null;
    }

    default:
      return null;
  }
}
