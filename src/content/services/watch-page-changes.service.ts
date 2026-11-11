import { URL_POLL_INTERVAL_MS } from '../constants/content';
import { HasPageUrlChanged } from '../lib/has-page-url-changed';

export type PageChange = { url: string; is_title_only: boolean };

// Content scripts run in an isolated world, so they cannot intercept the
// page's own history.pushState calls. Navigation events plus polling are used.
export function WatchPageChanges(
  OnPageChange: (change: PageChange) => void
): () => void {
  let last_url = location.href;
  let last_title = document.title;
  const navigation = (window as Window & { navigation?: EventTarget })
    .navigation;

  function Check(): void {
    const current_url = location.href;
    const current_title = document.title;
    const has_page_changed =
      current_url !== last_url && HasPageUrlChanged(last_url, current_url);
    const has_title_changed = current_title !== last_title;

    last_url = current_url;
    last_title = current_title;

    if (has_page_changed) {
      OnPageChange({ url: current_url, is_title_only: false });

      return;
    }

    if (has_title_changed) {
      OnPageChange({ url: current_url, is_title_only: true });
    }
  }

  const head_observer = new MutationObserver(Check);

  if (document.head) {
    head_observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  window.addEventListener('popstate', Check);
  navigation?.addEventListener('currententrychange', Check);

  const interval_id = setInterval(Check, URL_POLL_INTERVAL_MS);

  return () => {
    head_observer.disconnect();
    window.removeEventListener('popstate', Check);
    navigation?.removeEventListener('currententrychange', Check);
    clearInterval(interval_id);
  };
}
