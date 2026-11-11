import type { PageResult } from '@/features/chapter-translation';
import { HasWordAndNumberLines } from '@/lib/text-lines';
import type { BboxPx } from '@/services/database';
import { MIN_REGION_SIZE_PX } from '../constants/overlay';
import type {
  BlendedStyle,
  DocumentRect,
  DrawnRegion,
  OverlayPageCounts,
  OverlayPagePlan,
  PageBounds,
  PixelSize,
  PlacedPageLabels,
  StackedExtent
} from '../types/overlay';
import { IsUnchangedTranslation } from './is-unchanged-translation';
import { ListDrawnRegions, ListKeptRegions } from './list-drawn-regions';
import { PlacePageLabels } from './place-page-labels';
import { PlanBlendedRegion } from './plan-blended-region';
import { ScaleRegionBox } from './scale-region-box';

type PageResultInput = Pick<
  PageResult,
  'outcome' | 'image_width_px' | 'image_height_px' | 'regions'
>;

// The counts of the [content] overlay-page log, in its field order.
function CountOverlayPage(
  result: PageResultInput,
  placed_labels: PlacedPageLabels
): OverlayPageCounts {
  const { drawn_regions } = placed_labels;
  const plans = drawn_regions.flatMap(({ plan }) =>
    plan === null ? [] : [plan]
  );

  return {
    region_count: result.regions.length,
    blended_count: plans.length,
    current_style_count: drawn_regions.length - plans.length,
    unchanged_count:
      result.outcome === 'already_in_target_language'
        ? 0
        : result.regions.filter(region =>
            IsUnchangedTranslation(region.source_text, region.translated_text)
          ).length,
    label_count: plans.filter(plan => plan.kind === 'label').length,
    blur_count: plans.filter(plan => plan.patch?.kind === 'blur').length,
    tint_count: plans.filter(plan => plan.patch?.kind === 'tint').length,
    overflow_count: plans.filter(plan => plan.text.is_overflowing).length,
    moved_label_count: placed_labels.moved_label_count,
    replaced_label_count: placed_labels.replaced_label_count
  };
}

function ResolveRegionBounds(input: {
  bbox_px: BboxPx;
  natural_size: PixelSize;
  content_size: PixelSize;
  stacked_extent_px: StackedExtent;
}): PageBounds {
  const { bbox_px, natural_size, content_size, stacked_extent_px } = input;
  const is_reaching_above = bbox_px.y_px < 0;
  const is_reaching_below =
    bbox_px.y_px + bbox_px.height_px > natural_size.height_px;

  return {
    width_px: content_size.width_px,
    top_px: is_reaching_above ? stacked_extent_px.top_px : 0,
    bottom_px: is_reaching_below
      ? stacked_extent_px.bottom_px
      : content_size.height_px
  };
}

// Plans every drawn region of a page, in order. A region
// without appearance keeps today's style (`plan: null`). A region with
// appearance waits for the font: it is left out while `blended_style` is null.
// Labels are then placed so they avoid the text that stays on the page.
export function PlanOverlayPage(
  input: {
    result: PageResultInput;
    content_size: PixelSize;
    blended_style: BlendedStyle | null;
    stacked_extent_px?: StackedExtent;
  },
  dependencies = { ReadNowMs: () => performance.now() }
): OverlayPagePlan {
  const started_at_ms = dependencies.ReadNowMs();
  const { result, content_size, blended_style } = input;
  const natural_size: PixelSize = {
    width_px: result.image_width_px,
    height_px: result.image_height_px
  };
  const stacked_extent_px = input.stacked_extent_px ?? {
    top_px: 0,
    bottom_px: content_size.height_px
  };
  const content_rect: DocumentRect = { left_px: 0, top_px: 0, ...content_size };
  const planned_regions = ListDrawnRegions(result).flatMap(
    (region): DrawnRegion[] => {
      const region_rect = ScaleRegionBox(
        region.bbox_px,
        natural_size,
        content_rect
      );

      if (
        region_rect.width_px < MIN_REGION_SIZE_PX ||
        region_rect.height_px < MIN_REGION_SIZE_PX
      ) {
        return [];
      }

      const bounds = ResolveRegionBounds({
        bbox_px: region.bbox_px,
        natural_size,
        content_size,
        stacked_extent_px
      });

      if (!region.appearance) {
        return [{ region, region_rect, plan: null, bounds }];
      }

      if (blended_style === null) return [];

      const text = region.translated_text ?? region.source_text;
      const is_status_block =
        region.is_dialogue !== true &&
        HasWordAndNumberLines(region.source_text);
      const MeasureRegionText = is_status_block
        ? blended_style.MeasureTextKeepingLineBreaks
        : blended_style.MeasureText;

      return [
        {
          region,
          region_rect,
          bounds,
          plan: PlanBlendedRegion({
            appearance: region.appearance,
            bbox_px: region.bbox_px,
            neighbor_boxes_px: result.regions.flatMap(other_region =>
              other_region.region_id === region.region_id
                ? []
                : [other_region.bbox_px]
            ),
            kind: region.kind,
            is_status_block,
            is_dialogue: region.is_dialogue,
            natural_size,
            content_size,
            bounds,
            font: blended_style.font,
            is_blur_supported: blended_style.is_blur_supported,
            MeasureTextHeight: (width_px, font_size_px) =>
              MeasureRegionText(text, width_px, font_size_px),
            MeasureWidestWordWidth: font_size_px =>
              blended_style.MeasureWidestWord(text, font_size_px)
          })
        }
      ];
    }
  );

  const placed_labels = PlacePageLabels({
    drawn_regions: planned_regions,
    kept_lettering_rects: ListKeptRegions(result).map(region =>
      ScaleRegionBox(region.bbox_px, natural_size, content_rect)
    )
  });

  return {
    drawn_regions: placed_labels.drawn_regions,
    counts: CountOverlayPage(result, placed_labels),
    plan_ms: Math.round(dependencies.ReadNowMs() - started_at_ms)
  };
}
