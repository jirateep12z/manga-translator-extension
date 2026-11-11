import type { PageStatus } from '@/features/chapter-translation';
import { IsChromeExtension } from '@/lib/is-chrome-extension';
import { SendTabMessage } from '@/lib/messaging';
import { useCallback, useEffect, useRef, useState } from 'react';
import { UNAVAILABLE_PAGE_STATUS } from '../lib/describe-page-status';
import { ReadActiveTabStatus } from '../lib/read-active-tab-status';
import { WaitForPages } from '../lib/wait-for-pages';

type ActiveTabStatus = {
  tab_id: number | null;
  hostname: string | null;
  status: PageStatus;
};

const UNAVAILABLE_TAB_STATUS: ActiveTabStatus = {
  tab_id: null,
  hostname: null,
  status: UNAVAILABLE_PAGE_STATUS
};

async function QueryActiveTab(): Promise<{
  tab_id: number | null;
  url: string | null;
}> {
  const [active_tab] = await chrome.tabs.query({
    active: true,
    currentWindow: true
  });

  return { tab_id: active_tab?.id ?? null, url: active_tab?.url ?? null };
}

function ReadActiveTabStatusSafely(): Promise<ActiveTabStatus> {
  return ReadActiveTabStatus({ QueryActiveTab, SendTabMessage }).catch(
    (error: unknown) => {
      console.warn('[popup] read-active-tab-status', {
        outcome: 'failed',
        error
      });

      return UNAVAILABLE_TAB_STATUS;
    }
  );
}

export function UseActiveTabStatus(): ActiveTabStatus & {
  is_loading: boolean;
  is_waiting_for_pages: boolean;
  StartWaitingForPages: () => void;
  StopWaitingForPages: () => void;
} {
  const is_extension = IsChromeExtension();
  const [active_tab_status, set_active_tab_status] =
    useState<ActiveTabStatus | null>(
      is_extension ? null : UNAVAILABLE_TAB_STATUS
    );
  const [is_waiting_for_pages, set_is_waiting_for_pages] = useState(false);
  const cancel_waiting_ref = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!is_extension) return;

    let is_active = true;

    void ReadActiveTabStatusSafely().then(next_status => {
      if (is_active) set_active_tab_status(next_status);
    });

    return () => {
      is_active = false;
    };
  }, [is_extension]);

  const StopWaitingForPages = useCallback(() => {
    cancel_waiting_ref.current?.();
    cancel_waiting_ref.current = null;
    set_is_waiting_for_pages(false);
  }, []);

  const StartWaitingForPages = useCallback(() => {
    if (!is_extension) return;

    cancel_waiting_ref.current?.();
    set_is_waiting_for_pages(true);
    cancel_waiting_ref.current = WaitForPages({
      ReadStatus: async () => (await ReadActiveTabStatusSafely()).status,
      ScheduleMs: (Callback, delay_ms) => {
        const timer_id = window.setTimeout(Callback, delay_ms);

        return () => window.clearTimeout(timer_id);
      },
      NowMs: () => Date.now(),
      OnDone: () => {
        cancel_waiting_ref.current = null;
        set_is_waiting_for_pages(false);
      },
      OnStatus: status =>
        set_active_tab_status(previous_status =>
          previous_status ? { ...previous_status, status } : previous_status
        )
    });
  }, [is_extension]);

  useEffect(
    () => () => {
      cancel_waiting_ref.current?.();
      cancel_waiting_ref.current = null;
    },
    []
  );

  return {
    ...(active_tab_status ?? UNAVAILABLE_TAB_STATUS),
    is_loading: active_tab_status === null,
    is_waiting_for_pages,
    StartWaitingForPages,
    StopWaitingForPages
  };
}
