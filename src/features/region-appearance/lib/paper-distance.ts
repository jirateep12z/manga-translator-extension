import { CalculateLuma } from '@/lib/color';
import type { RgbColor } from '@/types/rgb-color';
import {
  DARK_PAPER_MAX_DISTANCE,
  LIGHT_BACKGROUND_MIN_LUMA,
  PAPER_MAX_DISTANCE
} from '../constants/region-appearance';

export function IsDarkBackground(background_color: RgbColor): boolean {
  return CalculateLuma(background_color) <= LIGHT_BACKGROUND_MIN_LUMA;
}

export function ReadPaperMaxDistance(background_color: RgbColor): number {
  return IsDarkBackground(background_color)
    ? DARK_PAPER_MAX_DISTANCE
    : PAPER_MAX_DISTANCE;
}
