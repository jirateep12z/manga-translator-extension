import { IsOwnExtensionSender } from '@/lib/extension-sender';
import { ReadHttpUrl } from '@/lib/read-http-url';
import { ReadControlRequest } from '../lib/next-chapter-control-guards';
import type {
  ControlKind,
  ControlRequest,
  ControlWriteResponse,
  GetControlResponse
} from '../types/next-chapter-control';
import {
  ReadStoredControl,
  RemoveStoredControl,
  WriteStoredControl
} from './next-chapter-control-storage.service';

const LOG_TAG = '[background] next-chapter-control';

type LogContext = Pick<ControlRequest, 'action' | 'control_kind'>;

function ReadSenderHostname(
  sender: chrome.runtime.MessageSender
): string | null {
  if (!IsOwnExtensionSender(sender) || typeof sender.tab?.url !== 'string') {
    return null;
  }

  return ReadHttpUrl(sender.tab.url)?.hostname ?? null;
}

function RespondToWrite(
  log_context: LogContext,
  pending_write: Promise<void>,
  SendResponse: (response: unknown) => void
): void {
  pending_write
    .then(() => SendResponse({ success: true } satisfies ControlWriteResponse))
    .catch((error: unknown) => {
      console.warn(LOG_TAG, { ...log_context, outcome: 'failed', error });
      SendResponse({ success: false } satisfies ControlWriteResponse);
    });
}

function RespondToRead(
  log_context: LogContext,
  control_kind: ControlKind,
  hostname: string,
  SendResponse: (response: unknown) => void
): void {
  ReadStoredControl(control_kind, hostname)
    .then(pick => SendResponse({ pick } satisfies GetControlResponse))
    .catch((error: unknown) => {
      console.warn(LOG_TAG, { ...log_context, outcome: 'failed', error });
      SendResponse({ pick: null } satisfies GetControlResponse);
    });
}

export function HandleReaderControlMessage(
  message: unknown,
  sender: chrome.runtime.MessageSender,
  SendResponse: (response: unknown) => void
): boolean {
  const request = ReadControlRequest(message);

  if (request === null) return false;

  const { control_kind } = request;
  const log_context: LogContext = { action: request.action, control_kind };
  const hostname = ReadSenderHostname(sender);

  if (hostname === null) {
    console.warn(LOG_TAG, { ...log_context, outcome: 'refused' });
    SendResponse(
      request.operation === 'get'
        ? ({ pick: null } satisfies GetControlResponse)
        : ({ success: false } satisfies ControlWriteResponse)
    );

    return false;
  }

  switch (request.operation) {
    case 'get':
      RespondToRead(log_context, control_kind, hostname, SendResponse);
      break;
    case 'save':
      RespondToWrite(
        log_context,
        WriteStoredControl(control_kind, hostname, request.pick, Date.now()),
        SendResponse
      );
      break;
    case 'remove':
      RespondToWrite(
        log_context,
        RemoveStoredControl(control_kind, hostname),
        SendResponse
      );
      break;
  }

  return true;
}
