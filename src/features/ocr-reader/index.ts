export { OCR_IDLE_ALARM_NAME } from './constants/ocr-offscreen';
export { AssembleOcrRegions } from './lib/assemble-regions';
export type { OcrRegionAssembly } from './lib/assemble-regions';
export { FilterOcrLines } from './lib/filter-ocr-lines';
export {
  IsOcrErrorCode,
  IsOcrOffscreenMessage,
  IsOcrRequest
} from './lib/is-ocr-message';
export {
  ComputeBandHeightPx,
  ComputeSeamStrip
} from './lib/seam-strip-geometry';
export type { PixelSizePx, SeamStrip } from './lib/seam-strip-geometry';
export { IsSeamTriggered, SelectSeamLines } from './lib/select-seam-lines';
export {
  HandleOcrIdleAlarm,
  WarmUpOcr
} from './services/offscreen-client.service';
export {
  ReadOcrLines,
  ReadPageWithOcr
} from './services/read-page-with-ocr.service';
export type {
  OcrPageReading,
  OcrReadPurpose
} from './services/read-page-with-ocr.service';
export type {
  OcrErrorCode,
  OcrReadPageRequest,
  OcrReply,
  OcrRequest,
  OcrWarmUpRequest
} from './types/ocr-messages';
