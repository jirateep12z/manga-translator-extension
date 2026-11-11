import type {
  ImageSource,
  PortPageJob,
  SeamNeighbor,
  SeamNeighbors
} from '../types/port-messages';

function IsSameSeamNeighbor(
  left: SeamNeighbor | null,
  right: SeamNeighbor | null
): boolean {
  if (left === null || right === null) return left === right;

  return (
    left.image_url === right.image_url &&
    left.is_referrer_hidden === right.is_referrer_hidden
  );
}

function IsSameSeamNeighbors(
  left: SeamNeighbors,
  right: SeamNeighbors
): boolean {
  return (
    IsSameSeamNeighbor(left.above, right.above) &&
    IsSameSeamNeighbor(left.below, right.below)
  );
}

function IsSameImageSource(left: ImageSource, right: ImageSource): boolean {
  if (left.type === 'url' && right.type === 'url') {
    return (
      left.image_url === right.image_url &&
      left.is_referrer_hidden === right.is_referrer_hidden
    );
  }

  if (left.type === 'inline' && right.type === 'inline') {
    return (
      left.mime_type === right.mime_type &&
      left.image_base64 === right.image_base64
    );
  }

  return false;
}

export function IsSamePageJob(left: PortPageJob, right: PortPageJob): boolean {
  return (
    left.series_id === right.series_id &&
    left.chapter_number === right.chapter_number &&
    left.page_index === right.page_index &&
    left.page_url === right.page_url &&
    left.page_hostname === right.page_hostname &&
    left.target_language === right.target_language &&
    left.is_retranslation === right.is_retranslation &&
    left.is_cache_only === right.is_cache_only &&
    left.run_started_at_ms === right.run_started_at_ms &&
    IsSameImageSource(left.image_source, right.image_source) &&
    IsSameSeamNeighbors(left.seam_neighbors, right.seam_neighbors)
  );
}
