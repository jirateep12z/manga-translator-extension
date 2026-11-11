import { CONTROL_NOUN_BY_KIND } from '../constants/next-chapter-control';
import type {
  ControlActionNames,
  ControlKind
} from '../types/next-chapter-control';

export function ListControlActionNames(
  control_kind: ControlKind
): ControlActionNames {
  const control_noun = CONTROL_NOUN_BY_KIND[control_kind];

  return {
    pick: `Pick ${control_noun}`,
    pick_again: `Pick ${control_noun} again`,
    test: `Test ${control_noun}`,
    remove: `Remove ${control_noun}`
  };
}
