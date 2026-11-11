import { IsRecord } from '@/lib/is-record';
import {
  CONTROL_ACTIONS_BY_KIND,
  MAX_CONTROL_LABEL_LENGTH,
  MAX_SELECTOR_LENGTH
} from '../constants/next-chapter-control';
import type {
  ControlActions,
  ControlKind,
  ControlPick,
  ControlRequest,
  StoredControlPick
} from '../types/next-chapter-control';

export function ReadControlPick(value: unknown): ControlPick | null {
  if (
    !IsRecord(value) ||
    typeof value.selector !== 'string' ||
    value.selector.length < 1 ||
    value.selector.length > MAX_SELECTOR_LENGTH ||
    typeof value.label !== 'string' ||
    value.label.length > MAX_CONTROL_LABEL_LENGTH
  ) {
    return null;
  }

  return { selector: value.selector, label: value.label };
}

export function ReadStoredControlPick(
  value: unknown
): StoredControlPick | null {
  const pick = ReadControlPick(value);

  if (
    pick === null ||
    !IsRecord(value) ||
    typeof value.picked_at_ms !== 'number' ||
    !Number.isFinite(value.picked_at_ms)
  ) {
    return null;
  }

  return { ...pick, picked_at_ms: value.picked_at_ms };
}

const CONTROL_ACTION_ENTRIES = Object.entries(CONTROL_ACTIONS_BY_KIND) as [
  ControlKind,
  ControlActions
][];

export function ReadControlRequest(message: unknown): ControlRequest | null {
  if (!IsRecord(message)) return null;

  for (const [control_kind, actions] of CONTROL_ACTION_ENTRIES) {
    if (message.action === actions.get) {
      return { action: actions.get, control_kind, operation: 'get' };
    }

    if (message.action === actions.remove) {
      return { action: actions.remove, control_kind, operation: 'remove' };
    }

    if (message.action === actions.save) {
      const pick = ReadControlPick(message);

      return pick === null
        ? null
        : { action: actions.save, control_kind, operation: 'save', pick };
    }
  }

  return null;
}
