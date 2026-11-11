import type { RgbColor } from '@/types/rgb-color';
import {
  ENCLOSURE_INK_MIN_DISTANCE,
  ENCLOSURE_INK_RUN_PX,
  ENCLOSURE_MARGIN_MIN_PX,
  ENCLOSURE_MARGIN_RATIO,
  ENCLOSURE_RAY_COUNT,
  ENCLOSURE_REACH_RATIO
} from '../constants/region-appearance';
import type { PixelBox, RgbaImage } from '../types/region-appearance';
import { MeasureDistanceAt } from './pixel-sampling';

type RayStart = {
  center_x_px: number;
  center_y_px: number;
  half_width_px: number;
  half_height_px: number;
};

function ComputeMarginPx(box: PixelBox): number {
  return Math.max(
    ENCLOSURE_MARGIN_MIN_PX,
    ENCLOSURE_MARGIN_RATIO *
      Math.min(box.right_px - box.left_px, box.bottom_px - box.top_px)
  );
}

function WidenBox(box: PixelBox): PixelBox {
  const margin_px = ComputeMarginPx(box);

  return {
    left_px: box.left_px - margin_px,
    top_px: box.top_px - margin_px,
    right_px: box.right_px + margin_px,
    bottom_px: box.bottom_px + margin_px
  };
}

function IsInsideWidenedBox(
  box: PixelBox,
  x_px: number,
  y_px: number
): boolean {
  return (
    x_px >= box.left_px &&
    x_px <= box.right_px &&
    y_px >= box.top_px &&
    y_px <= box.bottom_px
  );
}

function ComputeStartDistancePx(
  start: RayStart,
  direction_x: number,
  direction_y: number
): number {
  const horizontal_px =
    Math.abs(direction_x) < Number.EPSILON
      ? Infinity
      : start.half_width_px / Math.abs(direction_x);
  const vertical_px =
    Math.abs(direction_y) < Number.EPSILON
      ? Infinity
      : start.half_height_px / Math.abs(direction_y);

  return Math.min(horizontal_px, vertical_px);
}

function IsRayMeetingLine(input: {
  image: RgbaImage;
  start: RayStart;
  angle_rad: number;
  reach_px: number;
  IsInk: (pixel_index: number, x_px: number, y_px: number) => boolean;
}): boolean {
  const { image, start } = input;
  const direction_x = Math.cos(input.angle_rad);
  const direction_y = Math.sin(input.angle_rad);
  const start_distance_px = ComputeStartDistancePx(
    start,
    direction_x,
    direction_y
  );
  let ink_run_px = 0;

  for (let step_px = 0; step_px <= input.reach_px; step_px += 1) {
    const distance_px = start_distance_px + step_px;
    const x_px = Math.round(start.center_x_px + direction_x * distance_px);
    const y_px = Math.round(start.center_y_px + direction_y * distance_px);

    if (
      x_px < 0 ||
      y_px < 0 ||
      x_px >= image.width_px ||
      y_px >= image.height_px
    ) {
      return false;
    }

    ink_run_px = input.IsInk(y_px * image.width_px + x_px, x_px, y_px)
      ? ink_run_px + 1
      : 0;

    if (ink_run_px >= ENCLOSURE_INK_RUN_PX) return true;
  }

  return false;
}

export function MeasureEnclosure(input: {
  image: RgbaImage;
  box: PixelBox;
  background_color: RgbColor;
  excluded_boxes: readonly PixelBox[];
}): number {
  const { image, box, background_color } = input;
  const width_px = box.right_px - box.left_px;
  const height_px = box.bottom_px - box.top_px;
  const margin_px = ComputeMarginPx(box);
  const start: RayStart = {
    center_x_px: box.left_px + width_px / 2,
    center_y_px: box.top_px + height_px / 2,
    half_width_px: width_px / 2 + margin_px,
    half_height_px: height_px / 2 + margin_px
  };
  const reach_px = ENCLOSURE_REACH_RATIO * Math.max(width_px, height_px);
  const widened_boxes = input.excluded_boxes.map(WidenBox);
  const IsInk = (pixel_index: number, x_px: number, y_px: number) =>
    MeasureDistanceAt(image, pixel_index, background_color) >
      ENCLOSURE_INK_MIN_DISTANCE &&
    !widened_boxes.some(widened_box =>
      IsInsideWidenedBox(widened_box, x_px, y_px)
    );
  let line_ray_count = 0;

  for (let ray_index = 0; ray_index < ENCLOSURE_RAY_COUNT; ray_index += 1) {
    const angle_rad = (2 * Math.PI * ray_index) / ENCLOSURE_RAY_COUNT;

    line_ray_count += IsRayMeetingLine({
      image,
      start,
      angle_rad,
      reach_px,
      IsInk
    })
      ? 1
      : 0;
  }

  return line_ray_count / ENCLOSURE_RAY_COUNT;
}
