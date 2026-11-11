import { CONTROL_KEY_PREFIX_BY_KIND } from '../constants/next-chapter-control';
import { ReadStoredControlPick } from '../lib/next-chapter-control-guards';
import type {
  ControlKind,
  ControlPick,
  StoredControlPick
} from '../types/next-chapter-control';

function CreateControlKey(control_kind: ControlKind, hostname: string): string {
  return `${CONTROL_KEY_PREFIX_BY_KIND[control_kind]}${hostname}`;
}

async function ReadStoredEntry(
  control_kind: ControlKind,
  hostname: string
): Promise<StoredControlPick | null> {
  const key = CreateControlKey(control_kind, hostname);
  const stored = await chrome.storage.local.get(key);

  return ReadStoredControlPick(stored?.[key]);
}

export async function ReadStoredControl(
  control_kind: ControlKind,
  hostname: string
): Promise<ControlPick | null> {
  const stored_pick = await ReadStoredEntry(control_kind, hostname);

  return stored_pick === null
    ? null
    : { selector: stored_pick.selector, label: stored_pick.label };
}

export async function ReadStoredControlPickedAt(
  control_kind: ControlKind,
  hostname: string
): Promise<number | null> {
  return (await ReadStoredEntry(control_kind, hostname))?.picked_at_ms ?? null;
}

export async function WriteStoredControl(
  control_kind: ControlKind,
  hostname: string,
  pick: ControlPick,
  picked_at_ms: number
): Promise<void> {
  const stored_pick: StoredControlPick = {
    selector: pick.selector,
    label: pick.label,
    picked_at_ms
  };

  await chrome.storage.local.set({
    [CreateControlKey(control_kind, hostname)]: stored_pick
  });
}

export async function RemoveStoredControl(
  control_kind: ControlKind,
  hostname: string
): Promise<void> {
  await chrome.storage.local.remove(CreateControlKey(control_kind, hostname));
}
