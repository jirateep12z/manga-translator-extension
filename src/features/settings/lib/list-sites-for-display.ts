import { MAX_SITES_WITHOUT_SEARCH } from '../constants/settings';

export type SiteRemovalFocus =
  { kind: 'site'; hostname: string } | { kind: 'search' } | { kind: 'empty' };

export function ListSitesForDisplay(
  enabled_hostnames: readonly string[]
): string[] {
  return [...enabled_hostnames].sort((left, right) =>
    left.localeCompare(right)
  );
}

export function SelectHostnameToFocusAfterRemoval(
  sorted_hostnames: readonly string[],
  removed_hostname: string
): string | null {
  const removed_index = sorted_hostnames.indexOf(removed_hostname);

  if (removed_index < 0) return null;

  return (
    sorted_hostnames[removed_index + 1] ??
    sorted_hostnames[removed_index - 1] ??
    null
  );
}

export function FilterSites(
  sorted_hostnames: readonly string[],
  query: string
): string[] {
  const normalized_query = query.trim().toLowerCase();

  if (normalized_query === '') return [...sorted_hostnames];

  return sorted_hostnames.filter(hostname =>
    hostname.includes(normalized_query)
  );
}

export function ShouldShowSiteSearch(
  site_count: number,
  has_search_started: boolean
): boolean {
  return site_count > MAX_SITES_WITHOUT_SEARCH || has_search_started;
}

export function DescribeSiteFilter(
  visible_count: number,
  site_count: number,
  query: string
): string {
  if (query.trim() === '') return '';

  if (visible_count === 0) return 'No sites match your search.';

  return `${visible_count} of ${site_count} ${site_count === 1 ? 'site' : 'sites'}`;
}

export function SelectFocusAfterSiteRemoval(
  visible_hostnames: readonly string[],
  removed_hostname: string,
  remaining_site_count: number
): SiteRemovalFocus {
  const neighbor_hostname = SelectHostnameToFocusAfterRemoval(
    visible_hostnames,
    removed_hostname
  );

  if (neighbor_hostname !== null) {
    return { kind: 'site', hostname: neighbor_hostname };
  }

  return remaining_site_count > 0 ? { kind: 'search' } : { kind: 'empty' };
}
