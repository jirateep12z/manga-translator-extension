import type {
  GetPageStatusMessage,
  PageStatus
} from '@/features/chapter-translation';
import { ReadHttpUrl } from '@/lib/read-http-url';
import { IsPageStatus, UNAVAILABLE_PAGE_STATUS } from './describe-page-status';

export type ActiveTabDependencies = {
  QueryActiveTab: () => Promise<{ tab_id: number | null; url: string | null }>;
  SendTabMessage: (
    tab_id: number,
    message: GetPageStatusMessage
  ) => Promise<unknown>;
};

export async function ReadActiveTabStatus(
  dependencies: ActiveTabDependencies
): Promise<{
  tab_id: number | null;
  hostname: string | null;
  status: PageStatus;
}> {
  const { tab_id, url } = await dependencies.QueryActiveTab();

  if (tab_id === null) {
    return { tab_id, hostname: null, status: UNAVAILABLE_PAGE_STATUS };
  }

  const hostname = ReadHttpUrl(url ?? '')?.hostname ?? null;
  let response: unknown;

  // Pages without the content script (chrome://, the Web Store, or tabs
  // opened before install) reject the message.
  try {
    response = await dependencies.SendTabMessage(tab_id, {
      action: 'get-page-status'
    });
  } catch {
    return { tab_id, hostname, status: UNAVAILABLE_PAGE_STATUS };
  }

  return {
    tab_id,
    hostname,
    status: IsPageStatus(response) ? response : UNAVAILABLE_PAGE_STATUS
  };
}
