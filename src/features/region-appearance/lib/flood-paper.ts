import type { RgbColor } from '@/types/rgb-color';
import {
  MAX_SEARCH_WINDOW_PIXELS,
  OUTLINE_GAP_RADIUS_PX,
  SEARCH_REACH_BOX_RATIO,
  SEARCH_REACH_RATIO,
  SEED_INSET_RATIO,
  SEED_STEP
} from '../constants/region-appearance';
import type {
  ImageSize,
  PixelBox,
  RgbaImage
} from '../types/region-appearance';
import { ReadPaperMaxDistance } from './paper-distance';
import {
  ExpandPixelBox,
  IsPixelBoxInside,
  ReadPixelBoxArea
} from './pixel-box';
import { ListBoxPixels, MeasureDistanceAt } from './pixel-sampling';

// filled holds one byte for each window pixel, in window row-major order, set
// to 1 for filled pixels.
export type PaperFill = {
  window: PixelBox;
  filled: Uint8Array;
  filled_count: number;
  filled_box: PixelBox | null;
  is_reaching_edge: boolean;
};

export function IsClosedFill(fill: PaperFill): boolean {
  return fill.filled_count > 0 && !fill.is_reaching_edge;
}

export function MeasureFillCleanRatio(
  fill: PaperFill,
  text_box: PixelBox
): number {
  const { window, filled, filled_box } = fill;

  if (filled_box === null) return 0;

  const window_width_px = window.right_px - window.left_px;
  let foreign_count = 0;

  for (let y_px = filled_box.top_px; y_px < filled_box.bottom_px; y_px++) {
    const row_start = (y_px - window.top_px) * window_width_px;
    const is_text_row = y_px >= text_box.top_px && y_px < text_box.bottom_px;

    for (let x_px = filled_box.left_px; x_px < filled_box.right_px; x_px++) {
      if (filled[row_start + x_px - window.left_px] === 1) continue;

      const is_text_pixel =
        is_text_row && x_px >= text_box.left_px && x_px < text_box.right_px;

      if (!is_text_pixel) foreign_count++;
    }
  }

  return 1 - foreign_count / ReadPixelBoxArea(filled_box);
}

function ReadWindowArea(
  width_px: number,
  height_px: number,
  reach_px: number
): number {
  return (width_px + 2 * reach_px) * (height_px + 2 * reach_px);
}

export function ComputeSearchWindow(
  box: PixelBox,
  image_size: ImageSize,
  reference_height_px: number
): PixelBox | null {
  const width_px = box.right_px - box.left_px;
  const height_px = box.bottom_px - box.top_px;

  if (width_px * height_px > MAX_SEARCH_WINDOW_PIXELS) return null;

  let reach_px = Math.round(
    SEARCH_REACH_BOX_RATIO * Math.max(width_px, height_px) +
      SEARCH_REACH_RATIO * reference_height_px
  );

  if (
    ReadWindowArea(width_px, height_px, reach_px) > MAX_SEARCH_WINDOW_PIXELS
  ) {
    let low_px = 0;
    let high_px = reach_px;

    reach_px = 0;

    while (low_px <= high_px) {
      const middle_px = Math.floor((low_px + high_px) / 2);

      if (
        ReadWindowArea(width_px, height_px, middle_px) <=
        MAX_SEARCH_WINDOW_PIXELS
      ) {
        reach_px = middle_px;
        low_px = middle_px + 1;
      } else {
        high_px = middle_px - 1;
      }
    }
  }

  return ExpandPixelBox(box, reach_px, image_size);
}

function ListSeedPixels(image: RgbaImage, box: PixelBox): number[] {
  return ListBoxPixels(box, image.width_px, SEED_STEP);
}

function InsetSeedBox(box: PixelBox): PixelBox {
  const inset_x_px = Math.round(
    SEED_INSET_RATIO * (box.right_px - box.left_px)
  );
  const inset_y_px = Math.round(
    SEED_INSET_RATIO * (box.bottom_px - box.top_px)
  );

  return {
    left_px: box.left_px + inset_x_px,
    top_px: box.top_px + inset_y_px,
    right_px: box.right_px - inset_x_px,
    bottom_px: box.bottom_px - inset_y_px
  };
}

type PassableTest = (column: number, row: number) => boolean;

const UNKNOWN_STATE = 0;
const PAPER_STATE = 1;
const INK_STATE = 2;

function CreatePassableTest(input: {
  image: RgbaImage;
  window: PixelBox;
  background_color: RgbColor;
  gap_radius_px: number;
}): PassableTest {
  const { image, window, background_color, gap_radius_px } = input;
  const paper_max_distance = ReadPaperMaxDistance(background_color);

  if (gap_radius_px === 0) {
    return (column, row) =>
      MeasureDistanceAt(
        image,
        (window.top_px + row) * image.width_px + window.left_px + column,
        background_color
      ) < paper_max_distance;
  }

  const state_width_px = window.right_px - window.left_px + 2 * gap_radius_px;
  const paper_states = new Uint8Array(
    state_width_px * (window.bottom_px - window.top_px + 2 * gap_radius_px)
  );

  function IsPaperAt(x_px: number, y_px: number): boolean {
    if (
      x_px < 0 ||
      y_px < 0 ||
      x_px >= image.width_px ||
      y_px >= image.height_px
    ) {
      return true;
    }

    const state_index =
      (y_px - window.top_px + gap_radius_px) * state_width_px +
      x_px -
      window.left_px +
      gap_radius_px;

    if (paper_states[state_index] === UNKNOWN_STATE) {
      paper_states[state_index] =
        MeasureDistanceAt(
          image,
          y_px * image.width_px + x_px,
          background_color
        ) < paper_max_distance
          ? PAPER_STATE
          : INK_STATE;
    }

    return paper_states[state_index] === PAPER_STATE;
  }

  return (column, row) => {
    const x_px = window.left_px + column;
    const y_px = window.top_px + row;

    for (
      let near_y_px = y_px - gap_radius_px;
      near_y_px <= y_px + gap_radius_px;
      near_y_px++
    ) {
      for (
        let near_x_px = x_px - gap_radius_px;
        near_x_px <= x_px + gap_radius_px;
        near_x_px++
      ) {
        if (!IsPaperAt(near_x_px, near_y_px)) return false;
      }
    }

    return true;
  };
}

function GrowFill(fill: PaperFill, gap_radius_px: number): PaperFill {
  const { window, filled, filled_box } = fill;

  if (gap_radius_px === 0 || filled_box === null || fill.is_reaching_edge) {
    return fill;
  }

  const window_width_px = window.right_px - window.left_px;
  const window_height_px = window.bottom_px - window.top_px;
  const grown = filled.slice();
  let filled_count = fill.filled_count;
  let is_reaching_edge = false;

  for (let y_px = filled_box.top_px; y_px < filled_box.bottom_px; y_px++) {
    const row = y_px - window.top_px;

    for (let x_px = filled_box.left_px; x_px < filled_box.right_px; x_px++) {
      const column = x_px - window.left_px;

      if (filled[row * window_width_px + column] !== 1) continue;

      for (
        let near_row = Math.max(0, row - gap_radius_px);
        near_row <= Math.min(window_height_px - 1, row + gap_radius_px);
        near_row++
      ) {
        for (
          let near_column = Math.max(0, column - gap_radius_px);
          near_column <= Math.min(window_width_px - 1, column + gap_radius_px);
          near_column++
        ) {
          const near_index = near_row * window_width_px + near_column;

          if (grown[near_index] === 1) continue;

          grown[near_index] = 1;
          filled_count++;

          if (
            near_row === 0 ||
            near_row === window_height_px - 1 ||
            near_column === 0 ||
            near_column === window_width_px - 1
          ) {
            is_reaching_edge = true;
          }
        }
      }
    }
  }

  return {
    window,
    filled: grown,
    filled_count,
    filled_box: {
      left_px: Math.max(window.left_px, filled_box.left_px - gap_radius_px),
      top_px: Math.max(window.top_px, filled_box.top_px - gap_radius_px),
      right_px: Math.min(window.right_px, filled_box.right_px + gap_radius_px),
      bottom_px: Math.min(
        window.bottom_px,
        filled_box.bottom_px + gap_radius_px
      )
    },
    is_reaching_edge
  };
}

function FloodPaper(input: {
  image: RgbaImage;
  window: PixelBox;
  seed_pixels: readonly number[];
  IsPassable: PassableTest;
  gap_radius_px: number;
}): PaperFill {
  const { image, window, seed_pixels, IsPassable } = input;
  const window_width_px = window.right_px - window.left_px;
  const window_height_px = window.bottom_px - window.top_px;
  const filled = new Uint8Array(window_width_px * window_height_px);
  const pending_pixels: number[] = [];
  let filled_count = 0;
  let is_reaching_edge = false;
  let filled_left_column = window_width_px;
  let filled_top_row = window_height_px;
  let filled_right_column = -1;
  let filled_bottom_row = -1;

  function FillIfPaper(column: number, row: number): void {
    const window_index = row * window_width_px + column;

    if (filled[window_index] === 1) return;
    if (!IsPassable(column, row)) return;

    filled[window_index] = 1;
    filled_count++;
    filled_left_column = Math.min(filled_left_column, column);
    filled_top_row = Math.min(filled_top_row, row);
    filled_right_column = Math.max(filled_right_column, column);
    filled_bottom_row = Math.max(filled_bottom_row, row);

    if (
      row === 0 ||
      row === window_height_px - 1 ||
      column === 0 ||
      column === window_width_px - 1
    ) {
      is_reaching_edge = true;
    }

    pending_pixels.push(window_index);
  }

  for (const seed_pixel of seed_pixels) {
    if (is_reaching_edge) break;

    const x_px = seed_pixel % image.width_px;
    const y_px = (seed_pixel - x_px) / image.width_px;

    if (
      x_px >= window.left_px &&
      x_px < window.right_px &&
      y_px >= window.top_px &&
      y_px < window.bottom_px
    ) {
      FillIfPaper(x_px - window.left_px, y_px - window.top_px);
    }
  }

  for (
    let window_index = pending_pixels.pop();
    window_index !== undefined && !is_reaching_edge;
    window_index = pending_pixels.pop()
  ) {
    const column = window_index % window_width_px;
    const row = (window_index - column) / window_width_px;

    if (column > 0) FillIfPaper(column - 1, row);
    if (column < window_width_px - 1) FillIfPaper(column + 1, row);
    if (row > 0) FillIfPaper(column, row - 1);
    if (row < window_height_px - 1) FillIfPaper(column, row + 1);
  }

  return GrowFill(
    {
      window,
      filled,
      filled_count,
      filled_box:
        filled_count === 0
          ? null
          : {
              left_px: window.left_px + filled_left_column,
              top_px: window.top_px + filled_top_row,
              right_px: window.left_px + filled_right_column + 1,
              bottom_px: window.top_px + filled_bottom_row + 1
            },
      is_reaching_edge
    },
    input.gap_radius_px
  );
}

function FloodSeededPaper(input: {
  image: RgbaImage;
  window: PixelBox;
  box: PixelBox;
  background_color: RgbColor;
  gap_radius_px: number;
}): PaperFill {
  const { image, window, box, gap_radius_px } = input;
  const IsPassable = CreatePassableTest(input);
  const middle_fill = FloodPaper({
    image,
    window,
    seed_pixels: ListSeedPixels(image, InsetSeedBox(box)),
    IsPassable,
    gap_radius_px
  });

  if (
    middle_fill.filled_box !== null &&
    !IsPixelBoxInside(middle_fill.filled_box, box)
  ) {
    return middle_fill;
  }

  return FloodPaper({
    image,
    window,
    seed_pixels: ListSeedPixels(image, box),
    IsPassable,
    gap_radius_px
  });
}

export function FloodTextPaper(input: {
  image: RgbaImage;
  window: PixelBox;
  box: PixelBox;
  background_color: RgbColor;
}): PaperFill {
  const fill = FloodSeededPaper({ ...input, gap_radius_px: 0 });

  if (!fill.is_reaching_edge) return fill;

  const gap_fill = FloodSeededPaper({
    ...input,
    gap_radius_px: OUTLINE_GAP_RADIUS_PX
  });

  const is_gap_fill_around_text =
    IsClosedFill(gap_fill) &&
    gap_fill.filled_box !== null &&
    !IsPixelBoxInside(gap_fill.filled_box, input.box);

  return is_gap_fill_around_text ? gap_fill : fill;
}
