import type {
  PageResult,
  RenderedRegion
} from '@/features/chapter-translation';
import { IsUnchangedTranslation } from './is-unchanged-translation';

export function ListDrawnRegions(
  result: Pick<PageResult, 'outcome' | 'regions'>
): RenderedRegion[] {
  if (result.outcome === 'already_in_target_language') return [];

  return result.regions.filter(
    region =>
      !IsUnchangedTranslation(region.source_text, region.translated_text)
  );
}

export function ListKeptRegions(
  result: Pick<PageResult, 'regions'>
): RenderedRegion[] {
  return result.regions.filter(region =>
    IsUnchangedTranslation(region.source_text, region.translated_text)
  );
}
