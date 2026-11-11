import { IsRecord } from '@/lib/is-record';
import { SendRuntimeMessage } from '@/lib/messaging';
import {
  CONTROL_ACTIONS_BY_KIND,
  NEXT_CHAPTER_CONTROL_LOG_TAG
} from '../constants/next-chapter-control';
import { ReadControlPick } from '../lib/next-chapter-control-guards';
import type {
  ControlKind,
  ControlPick,
  GetControlMessage,
  RemoveControlMessage,
  SaveControlMessage
} from '../types/next-chapter-control';

export async function RequestControlPick(
  control_kind: ControlKind
): Promise<ControlPick | null> {
  const message: GetControlMessage = {
    action: CONTROL_ACTIONS_BY_KIND[control_kind].get
  };

  try {
    const response = await SendRuntimeMessage<unknown>(message);

    return IsRecord(response) ? ReadControlPick(response.pick) : null;
  } catch (error) {
    console.warn(NEXT_CHAPTER_CONTROL_LOG_TAG, {
      action: message.action,
      outcome: 'failed',
      error
    });

    return null;
  }
}

async function SendControlWrite(
  message: SaveControlMessage | RemoveControlMessage
): Promise<boolean> {
  try {
    const response = await SendRuntimeMessage<unknown>(message);

    return IsRecord(response) && response.success === true;
  } catch (error) {
    console.warn(NEXT_CHAPTER_CONTROL_LOG_TAG, {
      action: message.action,
      outcome: 'failed',
      error
    });

    return false;
  }
}

export function RequestSaveControlPick(
  control_kind: ControlKind,
  pick: ControlPick
): Promise<boolean> {
  return SendControlWrite({
    action: CONTROL_ACTIONS_BY_KIND[control_kind].save,
    selector: pick.selector,
    label: pick.label
  });
}

export function RequestRemoveControlPick(
  control_kind: ControlKind
): Promise<boolean> {
  return SendControlWrite({
    action: CONTROL_ACTIONS_BY_KIND[control_kind].remove
  });
}
