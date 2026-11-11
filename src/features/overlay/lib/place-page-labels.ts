import { MAX_VERTICAL_GROWTH_RATIO } from '../constants/overlay';
import type {
  BlendedTextPlan,
  DocumentRect,
  DrawnRegion,
  LabelRegionPlan,
  LabelShape,
  LabelSlot,
  PlacedPageLabels,
  RedrawnRegionPlan
} from '../types/overlay';
import { ListRedrawnRects } from './list-redrawn-rects';
import { ListLabelSlots } from './place-label';
import { IsClearOf } from './rect-overlap';

type LabelOutcome =
  | { kind: 'unchanged' }
  | { kind: 'placed'; slot: LabelSlot; is_moved: boolean }
  | { kind: 'replaced'; replacement: RedrawnRegionPlan };

type PlacementPass = {
  outcomes: LabelOutcome[];
  conflicting_replacements: ReadonlyMap<number, RedrawnRegionPlan>;
};

// A box in today's style grows around its vertical center to fit its text, by
// at most MAX_VERTICAL_GROWTH_RATIO of its height, so a label avoids that
// height too.
function GrowLegacyBox(region_rect: DocumentRect): DocumentRect {
  const growth_px = region_rect.height_px * MAX_VERTICAL_GROWTH_RATIO;

  return {
    ...region_rect,
    top_px: region_rect.top_px - growth_px / 2,
    height_px: region_rect.height_px + growth_px
  };
}

function ListFixedObstacles(
  drawn_region: DrawnRegion,
  replacement: RedrawnRegionPlan | undefined
): DocumentRect[] {
  const { plan, region_rect } = drawn_region;

  if (plan === null) return [GrowLegacyBox(region_rect)];

  if (plan.kind === 'redrawn') return ListRedrawnRects(plan);

  return replacement === undefined
    ? [region_rect]
    : [region_rect, ...ListRedrawnRects(replacement)];
}

function ReadTextShape(text: BlendedTextPlan): LabelShape {
  return {
    width_px: text.rect.width_px,
    height_px: text.rect.height_px,
    font_size_px: text.font_size_px
  };
}

function FindFreeSlot(
  drawn_region: DrawnRegion,
  plan: LabelRegionPlan,
  obstacle_groups: readonly (readonly DocumentRect[])[]
): { slot: LabelSlot; is_moved: boolean } | null {
  const slots = ListLabelSlots({
    region_rect: drawn_region.region_rect,
    default_rect: plan.text.rect,
    bounds: drawn_region.bounds,
    shapes: plan.shape_texts.map(ReadTextShape)
  });
  const slot_index = slots.findIndex(slot =>
    obstacle_groups.every(obstacles => IsClearOf(slot.rect, obstacles))
  );

  if (slot_index < 0) return null;

  return { slot: slots[slot_index], is_moved: slot_index > 0 };
}

function PlaceLabelsOnce(
  drawn_regions: readonly DrawnRegion[],
  kept_lettering_rects: readonly DocumentRect[],
  kept_replacements: ReadonlyMap<number, RedrawnRegionPlan>
): PlacementPass {
  const obstacle_groups = drawn_regions.map((drawn_region, region_index) =>
    ListFixedObstacles(drawn_region, kept_replacements.get(region_index))
  );
  const fixed_obstacles = [...kept_lettering_rects, ...obstacle_groups.flat()];
  const placed_label_rects: DocumentRect[] = [];
  const added_obstacles: DocumentRect[] = [];
  const outcomes: LabelOutcome[] = [];
  const conflicting_replacements = new Map<number, RedrawnRegionPlan>();

  for (const [region_index, drawn_region] of drawn_regions.entries()) {
    const { plan } = drawn_region;

    if (plan?.kind !== 'label') {
      outcomes.push({ kind: 'unchanged' });
      continue;
    }

    const kept_replacement = kept_replacements.get(region_index);

    if (kept_replacement !== undefined) {
      outcomes.push({ kind: 'replaced', replacement: kept_replacement });
      continue;
    }

    const free_slot = FindFreeSlot(drawn_region, plan, [
      fixed_obstacles,
      added_obstacles
    ]);

    if (free_slot !== null) {
      placed_label_rects.push(free_slot.slot.rect);
      added_obstacles.push(free_slot.slot.rect);
      outcomes.push({ kind: 'placed', ...free_slot });
      continue;
    }

    const replacement = plan.PlanReplacement([
      ...kept_lettering_rects,
      ...obstacle_groups.flatMap((obstacles, group_index) =>
        group_index === region_index ? [] : obstacles
      ),
      ...added_obstacles
    ]);
    const replacement_rects = ListRedrawnRects(replacement);

    if (placed_label_rects.some(rect => !IsClearOf(rect, replacement_rects))) {
      conflicting_replacements.set(region_index, replacement);
    }

    added_obstacles.push(...replacement_rects);
    outcomes.push({ kind: 'replaced', replacement });
  }

  return { outcomes, conflicting_replacements };
}

function ApplyLabelOutcome(
  drawn_region: DrawnRegion,
  outcome: LabelOutcome
): DrawnRegion {
  const { plan } = drawn_region;

  if (plan?.kind !== 'label' || outcome.kind === 'unchanged') {
    return drawn_region;
  }

  if (outcome.kind === 'replaced') {
    return { ...drawn_region, plan: outcome.replacement };
  }

  if (!outcome.is_moved) return drawn_region;

  return {
    ...drawn_region,
    plan: {
      ...plan,
      text: {
        ...plan.shape_texts[outcome.slot.shape_index],
        rect: outcome.slot.rect
      }
    }
  };
}

export function PlacePageLabels(input: {
  drawn_regions: readonly DrawnRegion[];
  kept_lettering_rects: readonly DocumentRect[];
}): PlacedPageLabels {
  const kept_replacements = new Map<number, RedrawnRegionPlan>();
  let pass = PlaceLabelsOnce(
    input.drawn_regions,
    input.kept_lettering_rects,
    kept_replacements
  );

  while (pass.conflicting_replacements.size > 0) {
    for (const [region_index, replacement] of pass.conflicting_replacements) {
      kept_replacements.set(region_index, replacement);
    }

    pass = PlaceLabelsOnce(
      input.drawn_regions,
      input.kept_lettering_rects,
      kept_replacements
    );
  }

  const { outcomes } = pass;

  return {
    drawn_regions: input.drawn_regions.map((drawn_region, region_index) =>
      ApplyLabelOutcome(drawn_region, outcomes[region_index])
    ),
    moved_label_count: outcomes.filter(
      outcome => outcome.kind === 'placed' && outcome.is_moved
    ).length,
    replaced_label_count: outcomes.filter(
      outcome => outcome.kind === 'replaced'
    ).length
  };
}
