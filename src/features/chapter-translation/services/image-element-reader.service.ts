import { ArrayBufferToBase64 } from '@/features/page-scanner';

const PNG_MIME_TYPE = 'image/png';

function IsImageLoaded(image_element: HTMLImageElement): boolean {
  return image_element.complete && image_element.naturalWidth > 0;
}

function EncodeCanvasAsPng(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise(resolve => canvas.toBlob(resolve, PNG_MIME_TYPE));
}

export async function ReadImageElementAsPng(
  image_element: HTMLImageElement
): Promise<{ image_base64: string; mime_type: typeof PNG_MIME_TYPE } | null> {
  if (!IsImageLoaded(image_element)) return null;

  try {
    const canvas = image_element.ownerDocument.createElement('canvas');

    canvas.width = image_element.naturalWidth;
    canvas.height = image_element.naturalHeight;

    const context = canvas.getContext('2d');

    if (!context) return null;

    context.drawImage(image_element, 0, 0);

    const png_blob = await EncodeCanvasAsPng(canvas);

    if (!png_blob) return null;

    return {
      image_base64: ArrayBufferToBase64(await png_blob.arrayBuffer()),
      mime_type: PNG_MIME_TYPE
    };
  } catch {
    return null;
  }
}
