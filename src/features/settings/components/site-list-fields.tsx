import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  DescribeSiteFilter,
  FilterSites,
  ListSitesForDisplay,
  SelectFocusAfterSiteRemoval,
  ShouldShowSiteSearch,
  type SiteRemovalFocus
} from '../lib/list-sites-for-display';
import { SetSiteEnabled } from '../lib/site-access';
import type { Settings } from '../types/settings';

type SiteListFieldsProps = {
  settings: Settings;
  OnSettingsChange: (next_settings: Settings) => void;
};

type PendingFocus = {
  removed_hostname: string;
  focus: SiteRemovalFocus;
};

export function SiteListFields({
  settings,
  OnSettingsChange
}: SiteListFieldsProps) {
  const sorted_hostnames = ListSitesForDisplay(settings.enabled_hostnames);
  const [query, set_query] = useState('');
  const [has_search_started, set_has_search_started] = useState(false);
  const [removal_message, set_removal_message] = useState('');
  const remove_buttons_by_hostname = useRef(
    new Map<string, HTMLButtonElement>()
  );
  const search_input_ref = useRef<HTMLInputElement>(null);
  const empty_state_ref = useRef<HTMLParagraphElement>(null);
  const pending_focus_ref = useRef<PendingFocus | null>(null);
  const visible_hostnames = FilterSites(sorted_hostnames, query);
  const is_search_shown = ShouldShowSiteSearch(
    sorted_hostnames.length,
    has_search_started
  );
  const filter_text = DescribeSiteFilter(
    visible_hostnames.length,
    sorted_hostnames.length,
    query
  );

  useEffect(() => {
    const pending_focus = pending_focus_ref.current;

    if (
      pending_focus === null ||
      settings.enabled_hostnames.includes(pending_focus.removed_hostname)
    ) {
      return;
    }

    pending_focus_ref.current = null;

    switch (pending_focus.focus.kind) {
      case 'site':
        remove_buttons_by_hostname.current
          .get(pending_focus.focus.hostname)
          ?.focus();

        return;
      case 'search':
        search_input_ref.current?.focus();

        return;
      case 'empty':
        empty_state_ref.current?.focus();
    }
  }, [settings.enabled_hostnames]);

  const HandleRemove = (hostname: string) => {
    pending_focus_ref.current = {
      removed_hostname: hostname,
      focus: SelectFocusAfterSiteRemoval(
        visible_hostnames,
        hostname,
        sorted_hostnames.length - 1
      )
    };
    set_removal_message(`Removed ${hostname}`);
    OnSettingsChange({
      ...settings,
      enabled_hostnames: SetSiteEnabled(
        settings.enabled_hostnames,
        hostname,
        false
      )
    });
  };

  return (
    <>
      {sorted_hostnames.length === 0 ? (
        <p
          ref={empty_state_ref}
          tabIndex={-1}
          className="text-muted-foreground text-sm"
        >
          No sites yet.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {is_search_shown ? (
            <>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
                />
                <Input
                  ref={search_input_ref}
                  aria-label="Search sites"
                  className="pl-8"
                  value={query}
                  onChange={event => {
                    set_has_search_started(true);
                    set_query(event.target.value);
                  }}
                />
              </div>
              <p
                role="status"
                className="text-muted-foreground min-h-4 text-xs"
              >
                {filter_text}
              </p>
            </>
          ) : null}
          {visible_hostnames.length === 0 ? null : (
            <ul className="flex max-h-81 scroll-py-1 flex-col gap-1 overflow-y-auto p-1">
              {visible_hostnames.map(hostname => (
                <li
                  key={hostname}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="min-w-0 truncate text-sm">{hostname}</span>
                  <Button
                    ref={remove_button => {
                      if (remove_button === null) return;

                      remove_buttons_by_hostname.current.set(
                        hostname,
                        remove_button
                      );

                      return () => {
                        remove_buttons_by_hostname.current.delete(hostname);
                      };
                    }}
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${hostname}`}
                    onClick={() => HandleRemove(hostname)}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p role="status" aria-live="polite" className="sr-only">
        {removal_message}
      </p>
    </>
  );
}
